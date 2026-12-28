import { createHmac } from "node:crypto";
import type { AuditEventInput } from "./types.js";

export interface StoredAuditEvent extends AuditEventInput {
  id: string;
  occurredAt: number;
}

export interface AuditWebhookConfig {
  url: string;
  signingSecret: string;
  allowPrivate?: boolean;
}

export interface SiemAuditLoggerOptions {
  persist?: (event: StoredAuditEvent) => Promise<void>;
  listEvents?: (orgId: string, limit: number) => Promise<StoredAuditEvent[]>;
  webhook?: AuditWebhookConfig;
  maxMemoryEvents?: number;
  fetchImpl?: typeof fetch;
}

function escapeCefHeader(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/[\r\n]+/g, " ");
}

function escapeCefExtension(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/=/g, "\\=")
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n");
}

function mapActionSeverity(action: string): number {
  const lower = action.toLowerCase();
  if (lower.includes("denied") || lower.includes("revoke") || lower.includes("xsw") || lower.includes("fail")) {
    return 7;
  }
  if (lower.includes("delete") || lower.includes("deprovision") || lower.includes("sso") || lower.includes("scim")) {
    return 5;
  }
  return 3;
}

/**
 * Formats an audit event as an ArcSight Common Event Format (CEF) record
 * with strict header pipe and extension equals/newline escaping.
 */
export function formatCefEvent(event: AuditEventInput): string {
  const timestampMs = event.occurredAt ?? Date.now();
  const severity = mapActionSeverity(event.action);
  const sigId = escapeCefHeader(event.action);
  const name = escapeCefHeader(`${event.resourceType}.${event.action}`);

  const extensions: string[] = [
    `rt=${timestampMs}`,
    `cs1Label=orgId`,
    `cs1=${escapeCefExtension(event.orgId)}`,
    `cs2Label=resourceType`,
    `cs2=${escapeCefExtension(event.resourceType)}`,
  ];

  if (event.resourceId) {
    extensions.push(`cs3Label=resourceId`, `cs3=${escapeCefExtension(event.resourceId)}`);
  }
  if (event.actorEmail) {
    extensions.push(`suser=${escapeCefExtension(event.actorEmail)}`);
  } else if (event.actorUserId) {
    extensions.push(`suser=${escapeCefExtension(event.actorUserId)}`);
  }
  if (event.ipAddress) {
    extensions.push(`src=${escapeCefExtension(event.ipAddress)}`);
  }
  if (event.userAgent) {
    extensions.push(`requestClientApplication=${escapeCefExtension(event.userAgent)}`);
  }
  if (event.metadata && Object.keys(event.metadata).length > 0) {
    extensions.push(`msg=${escapeCefExtension(JSON.stringify(event.metadata))}`);
  }

  return `CEF:0|VeloCanvas|Enterprise|1.0|${sigId}|${name}|${severity}|${extensions.join(" ")}`;
}

export function formatJsonlEvents(events: AuditEventInput[]): string {
  return events
    .map((evt) =>
      JSON.stringify({
        ...evt,
        occurredAt: new Date(evt.occurredAt ?? Date.now()).toISOString(),
      })
    )
    .join("\n");
}

export function signAuditWebhookPayload(
  secret: string,
  timestampSec: number,
  body: string
): string {
  const mac = createHmac("sha256", secret)
    .update(`${timestampSec}.${body}`, "utf8")
    .digest("hex");
  return `t=${timestampSec},v1=${mac}`;
}

function isBlockedWebhookHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const ipv4 = lower.startsWith("::ffff:") ? lower.slice(7) : lower;
  if (lower === "localhost" || lower === "::1" || lower === "::" || ipv4 === "0.0.0.0") return true;
  if (/^fe[89ab][0-9a-f]:/.test(lower) || /^f[cd][0-9a-f]{2}:/.test(lower)) return true;
  if (/^(0|10|127)\./.test(ipv4)) return true;
  if (/^192\.168\./.test(ipv4)) return true;
  if (/^169\.254\./.test(ipv4)) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ipv4)) return true;
  const match172 = /^172\.(\d+)\./.exec(ipv4);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export async function sendSignedAuditWebhook(
  config: AuditWebhookConfig,
  event: StoredAuditEvent,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; status: number }> {
  let parsed: URL;
  try {
    parsed = new URL(config.url);
  } catch {
    throw new Error(`Invalid SIEM webhook URL: ${config.url}`);
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Unsupported SIEM webhook protocol: ${parsed.protocol}`);
  }
  if (!config.allowPrivate && isBlockedWebhookHost(parsed.hostname)) {
    throw new Error(`Blocked private/loopback SIEM webhook target: ${parsed.hostname}`);
  }

  const timestampSec = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({
    ...event,
    cef: formatCefEvent(event),
  });
  const signature = signAuditWebhookPayload(config.signingSecret, timestampSec, body);

  const response = await fetchImpl(parsed.toString(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-VeloCanvas-Signature-256": signature,
      "X-VeloCanvas-Timestamp": String(timestampSec),
    },
    body,
  });

  return { ok: response.ok, status: response.status };
}

export class SiemAuditLogger {
  private readonly persist?: (event: StoredAuditEvent) => Promise<void>;
  private readonly listEventsFn?: (orgId: string, limit: number) => Promise<StoredAuditEvent[]>;
  private readonly webhook?: AuditWebhookConfig;
  private readonly fetchImpl: typeof fetch;
  private readonly maxMemoryEvents: number;
  private readonly ringBuffer: StoredAuditEvent[] = [];
  private sequence = 0;

  constructor(options: SiemAuditLoggerOptions = {}) {
    this.persist = options.persist;
    this.listEventsFn = options.listEvents;
    this.webhook = options.webhook;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.maxMemoryEvents = options.maxMemoryEvents ?? 1000;
  }

  async record(event: AuditEventInput): Promise<StoredAuditEvent> {
    this.sequence += 1;
    const stored: StoredAuditEvent = {
      ...event,
      id: `aud_${Date.now()}_${this.sequence}`,
      occurredAt: event.occurredAt ?? Date.now(),
    };

    if (this.persist) {
      await this.persist(stored);
    } else {
      this.ringBuffer.push(stored);
      if (this.ringBuffer.length > this.maxMemoryEvents) {
        this.ringBuffer.shift();
      }
    }

    if (this.webhook) {
      await sendSignedAuditWebhook(this.webhook, stored, this.fetchImpl);
    }

    return stored;
  }

  async list(orgId: string, limit = 100): Promise<StoredAuditEvent[]> {
    const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit)));
    if (this.listEventsFn) {
      return this.listEventsFn(orgId, safeLimit);
    }
    return this.ringBuffer
      .filter((evt) => evt.orgId === orgId)
      .slice(-safeLimit)
      .reverse();
  }

  async exportFormatted(
    orgId: string,
    format: "jsonl" | "cef",
    limit = 500
  ): Promise<{ contentType: string; body: string }> {
    const events = await this.list(orgId, limit);
    if (format === "cef") {
      return {
        contentType: "text/plain; charset=utf-8",
        body: events.map((evt) => formatCefEvent(evt)).join("\n"),
      };
    }
    return {
      contentType: "application/x-ndjson; charset=utf-8",
      body: formatJsonlEvents(events),
    };
  }

  async handleRequest(req: Request, subPath: string[]): Promise<Response> {
    if (req.method.toUpperCase() !== "GET") {
      return new Response(JSON.stringify({ error: "method_not_allowed" }), {
        status: 405,
        headers: { "Content-Type": "application/json" },
      });
    }

    const url = new URL(req.url);
    const orgId = url.searchParams.get("orgId") ?? "";
    if (!orgId) {
      return new Response(JSON.stringify({ error: "missing_org_id" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    const limitParam = Number(url.searchParams.get("limit") ?? "100");
    const limit = Number.isFinite(limitParam) ? limitParam : 100;

    if (subPath[0] === "export") {
      const format = url.searchParams.get("format") === "cef" ? "cef" : "jsonl";
      const exported = await this.exportFormatted(orgId, format, limit);
      return new Response(exported.body, {
        status: 200,
        headers: {
          "Content-Type": exported.contentType,
          "X-Content-Type-Options": "nosniff",
          "Content-Disposition": `attachment; filename="velocanvas-audit.${format === "cef" ? "cef" : "jsonl"}"`,
        },
      });
    }

    const events = await this.list(orgId, limit);
    return new Response(JSON.stringify({ events }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }
}
