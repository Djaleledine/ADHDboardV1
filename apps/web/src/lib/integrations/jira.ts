import type {
  ExternalCardSnapshot,
  IntegrationCardAdapter,
  IntegrationCardPatch,
} from "@velocanvas/sync";
import { verifyHmacSha256Hex } from "../security/crypto.js";
import { assertSafeExternalUrl, type DnsLookupFn } from "../security/ssrf.js";

export const JIRA_ECHO_ORIGIN = "integration:jira" as const;

export interface JiraAdapterConfig {
  baseUrl: string;
  email?: string;
  apiToken?: string;
  bearerToken?: string;
  resolveExternalId?: (nodeId: string) => Promise<string | null>;
  fetchImpl?: typeof fetch;
  dnsLookup?: DnsLookupFn;
  allowPrivate?: boolean;
}

interface AdfNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: AdfNode[];
}

/**
 * Safely converts Atlassian Document Format (ADF) JSON into plain markdown text
 * without injecting raw HTML.
 */
export function adfToPlainMarkdown(node: unknown): string {
  if (typeof node === "string") return node;
  if (!node || typeof node !== "object") return "";
  const adf = node as AdfNode;
  if (adf.type === "text") {
    return typeof adf.text === "string" ? adf.text : "";
  }
  if (adf.type === "hardBreak") {
    return "\n";
  }
  const children = Array.isArray(adf.content)
    ? adf.content.map((child) => adfToPlainMarkdown(child))
    : [];

  switch (adf.type) {
    case "heading": {
      const level =
        typeof adf.attrs?.level === "number"
          ? Math.max(1, Math.min(6, adf.attrs.level))
          : 2;
      return `${"#".repeat(level)} ${children.join("")}\n\n`;
    }
    case "paragraph":
      return `${children.join("")}\n\n`;
    case "listItem":
      return `- ${children.join("").trim()}\n`;
    case "bulletList":
    case "orderedList":
      return `${children.join("")}\n`;
    case "codeBlock":
      return `\`\`\`\n${children.join("")}\n\`\`\`\n\n`;
    default:
      return children.join("");
  }
}

function plainTextToAdf(text: string): AdfNode {
  const paragraphs = text.split(/\n{2,}/).filter((p) => p.length > 0);
  if (paragraphs.length === 0) {
    return { type: "doc", version: 1, content: [] } as AdfNode;
  }
  return {
    type: "doc",
    version: 1,
    content: paragraphs.map((p) => ({
      type: "paragraph",
      content: [{ type: "text", text: p }],
    })),
  } as AdfNode;
}

const JIRA_PRIORITY_TO_LABEL: Record<string, string> = {
  Highest: "priority:high",
  High: "priority:high",
  Medium: "priority:med",
  Low: "priority:low",
  Lowest: "priority:low",
};

const LABEL_TO_JIRA_PRIORITY: Record<string, string> = {
  "priority:high": "High",
  "priority:med": "Medium",
  "priority:low": "Low",
};

/**
 * Maps a Jira status name into a normalized board status slug.
 */
export function mapJiraStatusToBoard(statusName: string): string {
  const lower = statusName.trim().toLowerCase();
  if (lower.includes("done") || lower.includes("closed") || lower.includes("resolved")) {
    return "done";
  }
  if (lower.includes("progress") || lower.includes("review")) {
    return "in_progress";
  }
  return "todo";
}

/**
 * Verifies a Jira webhook HMAC-SHA256 signature (`X-Hub-Signature: sha256=<hex>`).
 */
export function verifyJiraWebhookSignature(
  secret: string,
  rawBody: string,
  signatureHeader: string
): boolean {
  if (!secret || !signatureHeader) return false;
  const trimmed = signatureHeader.trim();
  const hex = trimmed.startsWith("sha256=") ? trimmed.slice(7) : trimmed;
  return verifyHmacSha256Hex(secret, rawBody, hex);
}

/**
 * 2-way Jira REST API v3 card adapter implementing `IntegrationCardAdapter`.
 * Inbound updates are tagged with `origin: "integration:jira"` to prevent echo loops.
 */
export class JiraCardAdapter implements IntegrationCardAdapter {
  public readonly provider = "jira" as const;
  public readonly echoOrigin = JIRA_ECHO_ORIGIN;

  private readonly baseUrl: string;
  private readonly authHeader: string;
  private readonly resolveExternalId?: (nodeId: string) => Promise<string | null>;
  private readonly fetchImpl: typeof fetch;
  private readonly dnsLookup?: DnsLookupFn;
  private readonly allowPrivate: boolean;

  constructor(config: JiraAdapterConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    if (config.bearerToken) {
      this.authHeader = `Bearer ${config.bearerToken}`;
    } else if (config.email && config.apiToken) {
      this.authHeader = `Basic ${Buffer.from(`${config.email}:${config.apiToken}`, "utf8").toString("base64")}`;
    } else {
      throw new Error("JiraCardAdapter requires either bearerToken or email + apiToken");
    }
    this.resolveExternalId = config.resolveExternalId;
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch;
    this.dnsLookup = config.dnsLookup;
    this.allowPrivate = config.allowPrivate ?? false;
  }

  public parseUrl(url: string): string | null {
    try {
      const parsed = new URL(url.trim());
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
      const browseMatch = parsed.pathname.match(/\/browse\/([A-Z][A-Z0-9_]*-\d+)/i);
      if (browseMatch?.[1]) {
        return browseMatch[1].toUpperCase();
      }
      const selectedIssue = parsed.searchParams.get("selectedIssue");
      if (selectedIssue && /^[A-Z][A-Z0-9_]*-\d+$/i.test(selectedIssue.trim())) {
        return selectedIssue.trim().toUpperCase();
      }
      return null;
    } catch {
      return null;
    }
  }

  public async fetchItem(externalId: string): Promise<ExternalCardSnapshot> {
    const issueKey = externalId.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(issueKey)) {
      throw new Error(`Invalid Jira issue key: ${externalId}`);
    }

    const endpoint = `${this.baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}`;
    const safeUrl = await assertSafeExternalUrl(endpoint, {
      allowPrivate: this.allowPrivate,
      dnsLookup: this.dnsLookup,
    });

    const res = await this.fetchImpl(safeUrl.toString(), {
      method: "GET",
      headers: {
        Authorization: this.authHeader,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      throw new Error(`Jira fetchItem failed with HTTP ${res.status} for ${issueKey}`);
    }

    const data = (await res.json()) as {
      key?: string;
      fields?: {
        summary?: string;
        description?: unknown;
        status?: { name?: string };
        priority?: { name?: string };
        labels?: string[];
        assignee?: { displayName?: string; emailAddress?: string } | null;
        updated?: string;
      };
    };

    const fields = data.fields ?? {};
    const statusName = fields.status?.name ?? "To Do";
    const labels = Array.isArray(fields.labels) ? [...fields.labels] : [];
    const priorityName = fields.priority?.name;
    if (priorityName && JIRA_PRIORITY_TO_LABEL[priorityName]) {
      const pLabel = JIRA_PRIORITY_TO_LABEL[priorityName]!;
      if (!labels.includes(pLabel)) {
        labels.push(pLabel);
      }
    }

    const updatedMs = fields.updated ? Date.parse(fields.updated) : Date.now();

    return {
      provider: "jira",
      externalId: data.key ?? issueKey,
      url: `${this.baseUrl}/browse/${encodeURIComponent(data.key ?? issueKey)}`,
      title: typeof fields.summary === "string" ? fields.summary : issueKey,
      body: adfToPlainMarkdown(fields.description).trim(),
      status: mapJiraStatusToBoard(statusName),
      labels,
      assignee: fields.assignee?.displayName ?? fields.assignee?.emailAddress,
      externalUpdatedAt: Number.isFinite(updatedMs) ? updatedMs : Date.now(),
      rawMeta: {
        origin: JIRA_ECHO_ORIGIN,
        jiraStatus: statusName,
        jiraPriority: priorityName ?? null,
      },
    };
  }

  public async pushUpdate(nodeId: string, patch: IntegrationCardPatch): Promise<void> {
    const issueKey = this.resolveExternalId ? await this.resolveExternalId(nodeId) : nodeId;
    if (!issueKey) {
      throw new Error(`No linked Jira issue found for node ${nodeId}`);
    }

    const fields: Record<string, unknown> = {};
    if (patch.title !== undefined) {
      fields.summary = patch.title.slice(0, 255);
    }
    if (patch.body !== undefined) {
      fields.description = plainTextToAdf(patch.body);
    }
    if (patch.labels !== undefined) {
      const jiraLabels: string[] = [];
      for (const label of patch.labels) {
        const mappedPriority = LABEL_TO_JIRA_PRIORITY[label.toLowerCase()];
        if (mappedPriority) {
          fields.priority = { name: mappedPriority };
        } else {
          jiraLabels.push(label);
        }
      }
      fields.labels = jiraLabels;
    }

    if (Object.keys(fields).length === 0) {
      return;
    }

    const endpoint = `${this.baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}`;
    const safeUrl = await assertSafeExternalUrl(endpoint, {
      allowPrivate: this.allowPrivate,
      dnsLookup: this.dnsLookup,
    });

    const res = await this.fetchImpl(safeUrl.toString(), {
      method: "PUT",
      headers: {
        Authorization: this.authHeader,
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-VeloCanvas-Origin": JIRA_ECHO_ORIGIN,
      },
      body: JSON.stringify({ fields }),
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      throw new Error(`Jira pushUpdate failed with HTTP ${res.status} for ${issueKey}`);
    }
  }
}
