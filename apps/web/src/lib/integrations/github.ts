import type {
  ExternalCardSnapshot,
  IntegrationCardAdapter,
  IntegrationCardPatch,
} from "@velocanvas/sync";
import { verifyHmacSha256Hex } from "../security/crypto.js";
import { assertSafeExternalUrl, type DnsLookupFn } from "../security/ssrf.js";

export const GITHUB_ECHO_ORIGIN = "integration:github" as const;
const DEFAULT_GITHUB_API_BASE = "https://api.github.com";

export interface GitHubIssuesAdapterConfig {
  token: string;
  apiBaseUrl?: string;
  defaultRepo?: string;
  resolveExternalId?: (nodeId: string) => Promise<string | null>;
  fetchImpl?: typeof fetch;
  dnsLookup?: DnsLookupFn;
  allowPrivate?: boolean;
}

/**
 * Verifies a GitHub webhook `X-Hub-Signature-256` header (`sha256=<hex>`) using constant-time compare.
 */
export function verifyGitHubWebhookSignature(
  secret: string,
  rawBody: string,
  signatureHeader: string
): boolean {
  if (!secret || !signatureHeader) return false;
  const trimmed = signatureHeader.trim();
  if (!trimmed.startsWith("sha256=")) return false;
  return verifyHmacSha256Hex(secret, rawBody, trimmed.slice(7));
}

function parseIssueRef(
  externalId: string,
  defaultRepo?: string
): { owner: string; repo: string; issueNumber: number } | null {
  const trimmed = externalId.trim();
  const fullMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)#(\d+)$/);
  if (fullMatch) {
    return {
      owner: fullMatch[1]!,
      repo: fullMatch[2]!,
      issueNumber: Number(fullMatch[3]!),
    };
  }
  if (/^\d+$/.test(trimmed) && defaultRepo) {
    const repoParts = defaultRepo.split("/");
    if (repoParts.length === 2 && repoParts[0] && repoParts[1]) {
      return {
        owner: repoParts[0],
        repo: repoParts[1],
        issueNumber: Number(trimmed),
      };
    }
  }
  return null;
}

/**
 * 2-way GitHub Issues REST adapter implementing `IntegrationCardAdapter`.
 * Inbound updates are tagged with `origin: "integration:github"` to prevent echo loops.
 */
export class GitHubIssuesCardAdapter implements IntegrationCardAdapter {
  public readonly provider = "github" as const;
  public readonly echoOrigin = GITHUB_ECHO_ORIGIN;

  private readonly token: string;
  private readonly apiBaseUrl: string;
  private readonly defaultRepo?: string;
  private readonly resolveExternalId?: (nodeId: string) => Promise<string | null>;
  private readonly fetchImpl: typeof fetch;
  private readonly dnsLookup?: DnsLookupFn;
  private readonly allowPrivate: boolean;

  constructor(config: GitHubIssuesAdapterConfig) {
    if (!config.token.trim()) {
      throw new Error("GitHubIssuesCardAdapter requires a non-empty token");
    }
    this.token = config.token.trim();
    this.apiBaseUrl = (config.apiBaseUrl ?? DEFAULT_GITHUB_API_BASE).replace(/\/+$/, "");
    this.defaultRepo = config.defaultRepo;
    this.resolveExternalId = config.resolveExternalId;
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch;
    this.dnsLookup = config.dnsLookup;
    this.allowPrivate = config.allowPrivate ?? false;
  }

  public parseUrl(url: string): string | null {
    try {
      const parsed = new URL(url.trim());
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
      const match = parsed.pathname.match(/^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/issues\/(\d+)/);
      if (!match) return null;
      return `${match[1]}/${match[2]}#${match[3]}`;
    } catch {
      return null;
    }
  }

  public async fetchItem(externalId: string): Promise<ExternalCardSnapshot> {
    const ref = parseIssueRef(externalId, this.defaultRepo);
    if (!ref) {
      throw new Error(`Invalid GitHub issue reference (expected owner/repo#number): ${externalId}`);
    }

    const endpoint = `${this.apiBaseUrl}/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/issues/${ref.issueNumber}`;
    const safeUrl = await assertSafeExternalUrl(endpoint, {
      allowPrivate: this.allowPrivate,
      dnsLookup: this.dnsLookup,
    });

    const res = await this.fetchImpl(safeUrl.toString(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "VeloCanvas/1.0",
      },
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      throw new Error(`GitHub fetchItem failed with HTTP ${res.status} for ${externalId}`);
    }

    const issue = (await res.json()) as {
      number: number;
      title: string;
      body?: string | null;
      state: string;
      html_url: string;
      updated_at: string;
      labels?: Array<{ name?: string } | string>;
      assignee?: { login?: string } | null;
    };

    const labels = (issue.labels ?? [])
      .map((l) => (typeof l === "string" ? l : l.name ?? ""))
      .filter(Boolean);
    const updatedMs = Date.parse(issue.updated_at);

    return {
      provider: "github",
      externalId: `${ref.owner}/${ref.repo}#${issue.number}`,
      url: issue.html_url,
      title: issue.title,
      body: issue.body ?? "",
      status: issue.state === "closed" ? "done" : "todo",
      labels,
      assignee: issue.assignee?.login,
      externalUpdatedAt: Number.isFinite(updatedMs) ? updatedMs : Date.now(),
      rawMeta: {
        origin: GITHUB_ECHO_ORIGIN,
        state: issue.state,
        owner: ref.owner,
        repo: ref.repo,
        number: issue.number,
      },
    };
  }

  public async pushUpdate(nodeId: string, patch: IntegrationCardPatch): Promise<void> {
    const externalId = this.resolveExternalId ? await this.resolveExternalId(nodeId) : nodeId;
    if (!externalId) {
      throw new Error(`No linked GitHub issue found for node ${nodeId}`);
    }
    const ref = parseIssueRef(externalId, this.defaultRepo);
    if (!ref) {
      throw new Error(`Invalid GitHub issue reference: ${externalId}`);
    }

    const payload: Record<string, unknown> = {};
    if (patch.title !== undefined) {
      payload.title = patch.title.slice(0, 255);
    }
    if (patch.body !== undefined) {
      payload.body = patch.body;
    }
    if (patch.labels !== undefined) {
      payload.labels = patch.labels;
    }
    if (patch.status !== undefined) {
      payload.state = patch.status === "done" || patch.status === "closed" ? "closed" : "open";
    }
    if (Object.keys(payload).length === 0) {
      return;
    }

    const endpoint = `${this.apiBaseUrl}/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/issues/${ref.issueNumber}`;
    const safeUrl = await assertSafeExternalUrl(endpoint, {
      allowPrivate: this.allowPrivate,
      dnsLookup: this.dnsLookup,
    });

    const res = await this.fetchImpl(safeUrl.toString(), {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "VeloCanvas/1.0",
        "X-VeloCanvas-Origin": GITHUB_ECHO_ORIGIN,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      throw new Error(`GitHub pushUpdate failed with HTTP ${res.status} for ${externalId}`);
    }
  }
}
