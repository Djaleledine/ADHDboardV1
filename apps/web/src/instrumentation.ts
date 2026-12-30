/**
 * Next.js 15 Instrumentation Hook — Zero-Dependency EU Sentry Reporter.
 *
 * - Strictly prefers EU-region Sentry (`de.sentry.io` / `ingest.de.sentry.io`).
 * - Redacts PII (emails, Bearer tokens, cookies, API keys, IPv4 addresses) before egress.
 * - Zero session replay, zero request bodies, silent no-op when `SENTRY_DSN` is unset.
 */

export interface ParsedSentryDsn {
  dsn: string;
  publicKey: string;
  host: string;
  projectId: string;
  envelopeUrl: string;
  isEuRegion: boolean;
}

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const COOKIE_PAIR_RE = /\b(vc_session|vc_oidc_tx|set-cookie|cookie)\s*[:=]\s*[^\s;,]+/gi;
const IPV4_RE = /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g;
const SECRET_TOKEN_RE = /\b(?:sk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{16,}|xkeysib-[A-Za-z0-9-]{16,}|rk_(?:live|test)_[A-Za-z0-9]{12,}|whsec_[A-Za-z0-9]{12,})\b/g;

/**
 * Redacts emails, bearer tokens, session cookies, API secrets, and IPv4 addresses.
 */
export function scrubPii(input: string): string {
  if (!input) return "";
  return input
    .replace(BEARER_RE, "Bearer [REDACTED_TOKEN]")
    .replace(COOKIE_PAIR_RE, "$1=[REDACTED_COOKIE]")
    .replace(SECRET_TOKEN_RE, "[REDACTED_SECRET]")
    .replace(EMAIL_RE, "[REDACTED_EMAIL]")
    .replace(IPV4_RE, "[REDACTED_IP]");
}

/**
 * Parses a Sentry DSN into its envelope ingest URL and checks EU residency.
 */
export function parseSentryDsn(rawDsn: string | undefined): ParsedSentryDsn | null {
  if (!rawDsn || !rawDsn.trim()) return null;
  try {
    const parsed = new URL(rawDsn.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    const publicKey = parsed.username;
    const projectId = parsed.pathname.replace(/^\/+/, "").split("/")[0] ?? "";
    if (!publicKey || !projectId || !parsed.host) return null;

    const hostLower = parsed.hostname.toLowerCase();
    const isEuRegion =
      hostLower.endsWith(".de.sentry.io") ||
      hostLower === "de.sentry.io" ||
      hostLower.includes("eu.") ||
      hostLower.includes(".eu");

    return {
      dsn: rawDsn.trim(),
      publicKey,
      host: parsed.host,
      projectId,
      envelopeUrl: `${parsed.protocol}//${parsed.host}/api/${projectId}/envelope/`,
      isEuRegion,
    };
  } catch {
    return null;
  }
}

let euWarningLogged = false;

async function sendSentryEnvelope(
  err: unknown,
  meta: {
    routePath?: string;
    routeType?: string;
    method?: string;
    path?: string;
  }
): Promise<void> {
  const parsed = parseSentryDsn(process.env.SENTRY_DSN);
  if (!parsed) return;

  if (!parsed.isEuRegion && process.env.NODE_ENV === "production" && !euWarningLogged) {
    euWarningLogged = true;
    console.warn(
      "[velocanvas-obs] SENTRY_DSN does not appear to target an EU ingest host (expected *.de.sentry.io)."
    );
  }

  const errorObj = err instanceof Error ? err : new Error(String(err));
  const eventId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "")
      : `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 18)}`;

  const envelopeHeader = JSON.stringify({
    event_id: eventId,
    sent_at: new Date().toISOString(),
    dsn: parsed.dsn,
  });

  const itemHeader = JSON.stringify({ type: "event" });
  const eventPayload = JSON.stringify({
    event_id: eventId,
    timestamp: Math.floor(Date.now() / 1000),
    platform: "javascript",
    level: "error",
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development",
    tags: {
      region: process.env.VERCEL_REGION ?? "fra1",
      eu_residency: parsed.isEuRegion ? "true" : "unverified",
      route_type: meta.routeType ?? "unknown",
    },
    request: {
      method: meta.method ?? "UNKNOWN",
      url: scrubPii((meta.path ?? "").split("?")[0] ?? ""),
    },
    exception: {
      values: [
        {
          type: scrubPii(errorObj.name || "Error"),
          value: scrubPii((errorObj.message || "Unhandled server error").slice(0, 1000)),
        },
      ],
    },
    extra: {
      routePath: scrubPii(meta.routePath ?? ""),
      stackPreview: scrubPii((errorObj.stack ?? "").slice(0, 2000)),
      replayEnabled: false,
    },
  });

  const body = `${envelopeHeader}\n${itemHeader}\n${eventPayload}\n`;

  try {
    await fetch(parsed.envelopeUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${parsed.publicKey}, sentry_client=velocanvas-web/1.0`,
      },
      body,
      signal: AbortSignal.timeout(2_500),
    });
  } catch {
    // Never break request handling because observability egress failed.
  }
}

export async function register(): Promise<void> {
  const parsed = parseSentryDsn(process.env.SENTRY_DSN);
  if (parsed && !parsed.isEuRegion && process.env.NODE_ENV === "production") {
    euWarningLogged = true;
    console.warn(
      "[velocanvas-obs] SENTRY_DSN does not target an EU ingest host (expected *.de.sentry.io)."
    );
  }
}

export async function onRequestError(
  err: unknown,
  request: { path: string; method: string; headers: Record<string, string | string[] | undefined> },
  context: { routerKind: string; routePath: string; routeType: string; renderSource?: string }
): Promise<void> {
  await sendSentryEnvelope(err, {
    path: request.path,
    method: request.method,
    routePath: context.routePath,
    routeType: context.routeType,
  });
}
