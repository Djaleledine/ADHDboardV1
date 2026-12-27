import type {
  ExternalCardSnapshot,
  IntegrationCardAdapter,
  IntegrationCardPatch,
} from "@velocanvas/sync";
import { verifyHmacSha256Hex } from "../security/crypto.js";

export const SLACK_ECHO_ORIGIN = "integration:slack" as const;
export const SLACK_MAX_TIMESTAMP_DRIFT_SEC = 300;

export interface SlackAdapterConfig {
  botToken: string;
  defaultChannel?: string;
  fetchImpl?: typeof fetch;
}

export interface SlackMentionNotification {
  channel: string;
  boardId: string;
  boardTitle: string;
  nodeTitle: string;
  actorName: string;
  snippet: string;
  boardUrl: string;
}

export interface SlackUnfurlInput {
  boardId: string;
  boardUrl: string;
  visibility: "private" | "workspace" | "org";
  hasMembership: boolean;
  title?: string;
  nodeCount?: number;
}

export interface SlackUnfurlAttachment {
  title: string;
  text: string;
  color: string;
  blocks: Array<Record<string, unknown>>;
}

/**
 * Verifies a Slack Events / Interactivity request signature with strict 300s
 * timestamp replay protection (`X-Slack-Request-Timestamp` & `X-Slack-Signature`).
 */
export function verifySlackRequest(
  signingSecret: string,
  timestampHeader: string,
  rawBody: string,
  signatureHeader: string,
  nowSec = Math.floor(Date.now() / 1000)
): boolean {
  if (!signingSecret || !timestampHeader || !signatureHeader) return false;
  const trimmedTs = timestampHeader.trim();
  if (!/^\d+$/.test(trimmedTs)) return false;

  const ts = Number(trimmedTs);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > SLACK_MAX_TIMESTAMP_DRIFT_SEC) {
    return false;
  }

  const trimmedSig = signatureHeader.trim();
  if (!trimmedSig.startsWith("v0=")) return false;
  const sigHex = trimmedSig.slice(3);

  const baseString = `v0:${trimmedTs}:${rawBody}`;
  return verifyHmacSha256Hex(signingSecret, baseString, sigHex);
}

/**
 * Builds a Slack Block Kit link-unfurl payload.
 * Strictly guards private boards: when `visibility === "private"` and the caller
 * lacks verified membership, returns a generic sign-in stub with ZERO private content
 * (no board title, no node count, no snippet).
 */
export function buildSlackUnfurlAttachment(input: SlackUnfurlInput): SlackUnfurlAttachment {
  if (input.visibility === "private" && !input.hasMembership) {
    return {
      title: "Private VeloCanvas Board — Sign in to view",
      text: "This board is private. Sign in to VeloCanvas with an authorized account to view details.",
      color: "#64748b",
      blocks: [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: "*Private VeloCanvas Board — Sign in to view*\nAccess requires workspace authentication.",
          },
        },
        {
          type: "actions",
          elements: [
            {
              type: "button",
              text: { type: "plain_text", text: "Sign in to VeloCanvas" },
              url: input.boardUrl,
            },
          ],
        },
      ],
    };
  }

  const safeTitle = (input.title ?? "VeloCanvas Board").replace(/[<>]/g, "");
  const countLine =
    typeof input.nodeCount === "number" ? ` · ${input.nodeCount} cards` : "";

  return {
    title: safeTitle,
    text: `Collaborative VeloCanvas board${countLine}`,
    color: "#2563eb",
    blocks: [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*<${input.boardUrl}|${safeTitle}>*\nVeloCanvas Board${countLine}`,
        },
      },
    ],
  };
}

/**
 * Slack notification & link-unfurl adapter implementing `IntegrationCardAdapter`.
 */
export class SlackNotificationAdapter implements IntegrationCardAdapter {
  public readonly provider = "slack" as const;
  public readonly echoOrigin = SLACK_ECHO_ORIGIN;

  private readonly botToken: string;
  private readonly defaultChannel?: string;
  private readonly fetchImpl: typeof fetch;

  constructor(config: SlackAdapterConfig) {
    if (!config.botToken.trim()) {
      throw new Error("SlackNotificationAdapter requires a non-empty botToken");
    }
    this.botToken = config.botToken.trim();
    this.defaultChannel = config.defaultChannel;
    this.fetchImpl = config.fetchImpl ?? globalThis.fetch;
  }

  public parseUrl(url: string): string | null {
    try {
      const parsed = new URL(url.trim());
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
      const roomMatch = parsed.pathname.match(/\/(?:room|boards)\/([A-Za-z0-9_-]+)/);
      return roomMatch?.[1] ?? null;
    } catch {
      return null;
    }
  }

  public async fetchItem(externalId: string): Promise<ExternalCardSnapshot> {
    const [channel, ts] = externalId.split(":");
    if (!channel || !ts) {
      throw new Error(`Invalid Slack message reference (expected channel:ts): ${externalId}`);
    }

    const endpoint = new URL("https://slack.com/api/conversations.history");
    endpoint.searchParams.set("channel", channel);
    endpoint.searchParams.set("latest", ts);
    endpoint.searchParams.set("oldest", ts);
    endpoint.searchParams.set("inclusive", "true");
    endpoint.searchParams.set("limit", "1");

    const res = await this.fetchImpl(endpoint.toString(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${this.botToken}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      throw new Error(`Slack conversations.history failed with HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      messages?: Array<{ text?: string; ts?: string; user?: string }>;
    };

    if (!data.ok) {
      throw new Error(data.error || "Slack API error");
    }

    const msg = data.messages?.[0];
    if (!msg) {
      throw new Error(`Slack message not found: ${externalId}`);
    }

    const tsSec = msg.ts ? Number(msg.ts) : Date.now() / 1000;
    return {
      provider: "slack",
      externalId,
      url: `https://slack.com/archives/${encodeURIComponent(channel)}/p${ts.replace(".", "")}`,
      title: (msg.text ?? "Slack message").slice(0, 120),
      body: msg.text ?? "",
      status: "todo",
      labels: ["slack"],
      assignee: msg.user,
      externalUpdatedAt: Number.isFinite(tsSec) ? Math.round(tsSec * 1000) : Date.now(),
      rawMeta: { origin: SLACK_ECHO_ORIGIN, channel, ts },
    };
  }

  public async pushUpdate(nodeId: string, patch: IntegrationCardPatch): Promise<void> {
    if (!this.defaultChannel) {
      throw new Error("SlackNotificationAdapter requires defaultChannel for pushUpdate");
    }
    const textParts: string[] = [];
    if (patch.title) textParts.push(`*${patch.title}*`);
    if (patch.status) textParts.push(`Status: \`${patch.status}\``);
    if (patch.body) textParts.push(patch.body.slice(0, 500));

    await this.postMessage(
      this.defaultChannel,
      textParts.join("\n") || `Updated card ${nodeId}`
    );
  }

  public async sendMentionNotification(notification: SlackMentionNotification): Promise<void> {
    const safeBoard = notification.boardTitle.replace(/[<>]/g, "");
    const safeActor = notification.actorName.replace(/[<>]/g, "");
    const safeNode = notification.nodeTitle.replace(/[<>]/g, "");
    const safeSnippet = notification.snippet.slice(0, 300).replace(/[<>]/g, "");
    const text = `*${safeActor}* mentioned you on *${safeNode}* in <${notification.boardUrl}|${safeBoard}>:\n> ${safeSnippet}`;
    await this.postMessage(notification.channel, text);
  }

  public async postMessage(channel: string, text: string): Promise<{ ts?: string }> {
    const res = await this.fetchImpl("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.botToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        channel,
        text,
        unfurl_links: false,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      throw new Error(`Slack chat.postMessage failed with HTTP ${res.status}`);
    }

    const data = (await res.json()) as { ok?: boolean; error?: string; ts?: string };
    if (!data.ok) {
      throw new Error(data.error || "Slack chat.postMessage error");
    }
    return { ts: data.ts };
  }
}
