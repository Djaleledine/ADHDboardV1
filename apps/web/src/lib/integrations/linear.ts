import type {
  ExternalCardSnapshot,
  IntegrationCardAdapter,
  IntegrationCardPatch,
} from "@velocanvas/sync";
import { verifyHmacSha256Hex } from "../security/crypto.js";
import { assertSafeExternalUrl, type DnsLookupFn } from "../security/ssrf.js";

export const LINEAR_ECHO_ORIGIN = "integration:linear" as const;
const DEFAULT_LINEAR_GRAPHQL_URL = "https://api.linear.app/graphql";

export interface LinearAdapterConfig {
  apiKey: string;
  endpointUrl?: string;
  resolveExternalId?: (nodeId: string) => Promise<string | null>;
  fetchImpl?: typeof fetch;
  dnsLookup?: DnsLookupFn;
  allowPrivate?: boolean;
}

const GET_ISSUE_QUERY = `
  query VeloCanvasGetIssue($id: String!) {
    issue(id: $id) {
      id
      identifier
      title
      description
      url
      updatedAt
      priority
      state {
        name
        type
      }
      assignee {
        name
        email
      }
      labels {
        nodes {
          name
        }
      }
    }
  }
`;

const UPDATE_ISSUE_MUTATION = `
  mutation VeloCanvasUpdateIssue($id: String!, $input: IssueUpdateInput!) {
    issueUpdate(id: $id, input: $input) {
      success
      issue {
        id
        identifier
        updatedAt
      }
    }
  }
`;

/**
 * Verifies a Linear webhook `Linear-Signature` header (HMAC-SHA256 hex digest of raw body).
 */
export function verifyLinearWebhookSignature(
  secret: string,
  rawBody: string,
  signatureHeader: string
): boolean {
  if (!secret || !signatureHeader) return false;
  return verifyHmacSha256Hex(secret, rawBody, signatureHeader.trim());
}

/**
 * 2-way Linear GraphQL card adapter implementing `IntegrationCardAdapter`.
 * Inbound updates are tagged with `origin: "integration:linear"` to prevent echo loops.
 */
export class LinearCardAdapter implements IntegrationCardAdapter {
  public readonly provider = "linear" as const;
  public readonly echoOrigin = LINEAR_ECHO_ORIGIN;

  private readonly apiKey: string;
  private readonly endpointUrl: string;
  private readonly resolveExternalId?: (nodeId: string) => Promise<string | null>;
  private readonly fetchImpl: typeof fetch;
  private readonly dnsLookup?: DnsLookupFn;
  private readonly allowPrivate: boolean;

  constructor(config: LinearAdapterConfig) {
    if (!config.apiKey.trim()) {
      throw new Error("LinearCardAdapter requires a non-empty apiKey");
    }
    this.apiKey = config.apiKey.trim();
    this.endpointUrl = (config.endpointUrl ?? DEFAULT_LINEAR_GRAPHQL_URL).trim();
    this.resolveExternalId = config.resolveExternalId;
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch;
    this.dnsLookup = config.dnsLookup;
    this.allowPrivate = config.allowPrivate ?? false;
  }

  public parseUrl(url: string): string | null {
    try {
      const parsed = new URL(url.trim());
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
      if (parsed.hostname !== "linear.app" && !parsed.hostname.endsWith(".linear.app")) {
        return null;
      }
      const match = parsed.pathname.match(/\/issue\/([A-Z][A-Z0-9_]*-\d+)/i);
      return match?.[1] ? match[1].toUpperCase() : null;
    } catch {
      return null;
    }
  }

  private async graphqlRequest<T>(
    query: string,
    variables: Record<string, unknown>
  ): Promise<T> {
    const safeUrl = await assertSafeExternalUrl(this.endpointUrl, {
      allowPrivate: this.allowPrivate,
      dnsLookup: this.dnsLookup,
    });

    const res = await this.fetchImpl(safeUrl.toString(), {
      method: "POST",
      headers: {
        Authorization: this.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-VeloCanvas-Origin": LINEAR_ECHO_ORIGIN,
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      throw new Error(`Linear GraphQL request failed with HTTP ${res.status}`);
    }

    const body = (await res.json()) as {
      data?: T;
      errors?: Array<{ message?: string }>;
    };

    if (body.errors && body.errors.length > 0) {
      throw new Error(body.errors[0]?.message || "Linear GraphQL returned errors");
    }
    if (!body.data) {
      throw new Error("Linear GraphQL response missing data");
    }
    return body.data;
  }

  public async fetchItem(externalId: string): Promise<ExternalCardSnapshot> {
    const cleanId = externalId.trim();
    if (!cleanId) {
      throw new Error("Linear externalId must not be empty");
    }

    const data = await this.graphqlRequest<{
      issue?: {
        id: string;
        identifier: string;
        title: string;
        description?: string | null;
        url: string;
        updatedAt: string;
        priority?: number;
        state?: { name?: string; type?: string } | null;
        assignee?: { name?: string; email?: string } | null;
        labels?: { nodes?: Array<{ name: string }> } | null;
      } | null;
    }>(GET_ISSUE_QUERY, { id: cleanId });

    const issue = data.issue;
    if (!issue) {
      throw new Error(`Linear issue not found: ${cleanId}`);
    }

    const stateType = (issue.state?.type ?? "").toLowerCase();
    const mappedStatus =
      stateType === "completed" || stateType === "canceled"
        ? "done"
        : stateType === "started"
          ? "in_progress"
          : "todo";

    const updatedMs = Date.parse(issue.updatedAt);

    return {
      provider: "linear",
      externalId: issue.identifier || issue.id,
      url: issue.url,
      title: issue.title,
      body: issue.description ?? "",
      status: mappedStatus,
      labels: (issue.labels?.nodes ?? []).map((n) => n.name),
      assignee: issue.assignee?.name ?? issue.assignee?.email,
      externalUpdatedAt: Number.isFinite(updatedMs) ? updatedMs : Date.now(),
      rawMeta: {
        origin: LINEAR_ECHO_ORIGIN,
        linearId: issue.id,
        linearState: issue.state?.name ?? null,
        linearPriority: issue.priority ?? 0,
      },
    };
  }

  public async pushUpdate(nodeId: string, patch: IntegrationCardPatch): Promise<void> {
    const issueId = this.resolveExternalId ? await this.resolveExternalId(nodeId) : nodeId;
    if (!issueId) {
      throw new Error(`No linked Linear issue found for node ${nodeId}`);
    }

    const input: Record<string, unknown> = {};
    if (patch.title !== undefined) {
      input.title = patch.title.slice(0, 255);
    }
    if (patch.body !== undefined) {
      input.description = patch.body;
    }

    if (Object.keys(input).length === 0) {
      return;
    }

    const result = await this.graphqlRequest<{
      issueUpdate?: { success?: boolean };
    }>(UPDATE_ISSUE_MUTATION, { id: issueId, input });

    if (!result.issueUpdate?.success) {
      throw new Error(`Linear issueUpdate failed for ${issueId}`);
    }
  }
}
