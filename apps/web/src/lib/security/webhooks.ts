import crypto from "node:crypto";
import { computeHmacSha256Hex, decryptSecret, verifyHmacSha256Hex } from "./crypto.js";
import { assertSafeExternalUrl, type DnsLookupFn } from "./ssrf.js";

export const WEBHOOK_SIGNATURE_HEADER = "X-VeloCanvas-Signature-256";
export const WEBHOOK_EVENT_HEADER = "X-VeloCanvas-Event";
export const WEBHOOK_DELIVERY_HEADER = "X-VeloCanvas-Delivery-Id";

export const WEBHOOK_EVENTS = [
  "board.created",
  "board.updated",
  "board.deleted",
  "comment.created",
  "comment.resolved",
  "mention.created",
  "share.created",
  "share.revoked",
  "integration.synced",
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export interface WebhookTarget {
  id: string;
  orgId: string;
  url: string;
  secret: string;
  events: string[];
  active: boolean;
}

export interface WebhookDeliveryLogEntry {
  deliveryId: string;
  webhookId: string;
  event: WebhookEvent;
  payload: Record<string, unknown>;
  attempt: number;
  status: "pending" | "delivered" | "failed";
  responseStatus: number | null;
  errorMessage: string | null;
  nextRetryAt: Date | null;
  deliveredAt: Date | null;
}

export interface WebhookDeliveryStore {
  recordAttempt(entry: WebhookDeliveryLogEntry): Promise<void>;
  listTargets?(orgId: string, event: WebhookEvent): Promise<WebhookTarget[]>;
}

export interface WebhookDeliveryResult {
  deliveryId: string;
  webhookId: string;
  delivered: boolean;
  attempts: number;
  responseStatus: number | null;
  errorMessage: string | null;
}

export interface WebhookDispatcherOptions {
  fetchImpl?: typeof fetch;
  store?: WebhookDeliveryStore;
  allowPrivate?: boolean;
  maxAttempts?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  dnsLookup?: DnsLookupFn;
  sleepImpl?: (ms: number) => Promise<void>;
  nowSecFn?: () => number;
}

/**
 * Produces the `X-VeloCanvas-Signature-256` header value (`t=<unixSec>,v1=<hmac-sha256 hex>`).
 */
export function signWebhookPayload(
  secret: string,
  timestampSec: number,
  rawBody: string
): string {
  const sig = computeHmacSha256Hex(secret, `${timestampSec}.${rawBody}`);
  return `t=${timestampSec},v1=${sig}`;
}

/**
 * Verifies an `X-VeloCanvas-Signature-256` header with replay drift protection.
 */
export function verifyWebhookSignature(
  secret: string,
  signatureHeader: string,
  rawBody: string,
  options: { maxDriftSec?: number; nowSec?: number } = {}
): boolean {
  if (!secret || !signatureHeader) return false;
  const parts = signatureHeader.split(",");
  let timestampStr = "";
  let sigHex = "";
  for (const part of parts) {
    const [k, v] = part.trim().split("=", 2);
    if (k === "t" && v) timestampStr = v;
    if (k === "v1" && v) sigHex = v;
  }
  if (!/^\d+$/.test(timestampStr) || !sigHex) return false;

  const timestampSec = Number(timestampStr);
  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  const maxDriftSec = options.maxDriftSec ?? 300;
  if (Math.abs(nowSec - timestampSec) > maxDriftSec) {
    return false;
  }

  return verifyHmacSha256Hex(secret, `${timestampSec}.${rawBody}`, sigHex);
}

/**
 * Decrypts a stored webhook signing secret from the `webhooks.signing_secret_encrypted` column.
 */
export function decryptWebhookSecret(
  encryptedSecret: Buffer | Uint8Array,
  encryptionKey?: string
): string {
  return decryptSecret(encryptedSecret, encryptionKey);
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

/**
 * Outbound webhook dispatcher enforcing DNS-resolving SSRF checks, HMAC-SHA256
 * payload signatures, redirect blocking, exponential backoff retries, and delivery logging.
 */
export class WebhookDispatcher {
  private readonly fetchImpl: typeof fetch;
  private readonly store?: WebhookDeliveryStore;
  private readonly allowPrivate: boolean;
  private readonly maxAttempts: number;
  private readonly baseDelayMs: number;
  private readonly timeoutMs: number;
  private readonly dnsLookup?: DnsLookupFn;
  private readonly sleepImpl: (ms: number) => Promise<void>;
  private readonly nowSecFn: () => number;

  constructor(options: WebhookDispatcherOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.store = options.store;
    this.allowPrivate =
      options.allowPrivate ?? process.env.ALLOW_PRIVATE_WEBHOOKS === "true";
    this.maxAttempts = Math.max(1, Math.min(8, options.maxAttempts ?? 5));
    this.baseDelayMs = Math.max(0, options.baseDelayMs ?? 500);
    this.timeoutMs = Math.max(1_000, options.timeoutMs ?? 10_000);
    this.dnsLookup = options.dnsLookup;
    this.sleepImpl = options.sleepImpl ?? defaultSleep;
    this.nowSecFn = options.nowSecFn ?? (() => Math.floor(Date.now() / 1000));
  }

  public async deliverOne(
    target: WebhookTarget,
    event: WebhookEvent,
    payload: Record<string, unknown>
  ): Promise<WebhookDeliveryResult> {
    const deliveryId = crypto.randomUUID();
    const bodyObject = {
      id: deliveryId,
      event,
      occurredAt: new Date(this.nowSecFn() * 1000).toISOString(),
      data: payload,
    };
    const rawBody = JSON.stringify(bodyObject);

    let safeUrl: URL;
    try {
      safeUrl = await assertSafeExternalUrl(target.url, {
        allowPrivate: this.allowPrivate,
        dnsLookup: this.dnsLookup,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Blocked webhook URL";
      await this.store?.recordAttempt({
        deliveryId,
        webhookId: target.id,
        event,
        payload: bodyObject,
        attempt: 1,
        status: "failed",
        responseStatus: null,
        errorMessage: message,
        nextRetryAt: null,
        deliveredAt: null,
      });
      return {
        deliveryId,
        webhookId: target.id,
        delivered: false,
        attempts: 1,
        responseStatus: null,
        errorMessage: message,
      };
    }

    let lastStatus: number | null = null;
    let lastError: string | null = null;

    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      const timestampSec = this.nowSecFn();
      const signature = signWebhookPayload(target.secret, timestampSec, rawBody);

      try {
        const res = await this.fetchImpl(safeUrl.toString(), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "VeloCanvas-Webhooks/1.0",
            [WEBHOOK_SIGNATURE_HEADER]: signature,
            [WEBHOOK_EVENT_HEADER]: event,
            [WEBHOOK_DELIVERY_HEADER]: deliveryId,
          },
          body: rawBody,
          redirect: "error",
          signal: AbortSignal.timeout(this.timeoutMs),
        });

        lastStatus = res.status;

        if (res.ok) {
          await this.store?.recordAttempt({
            deliveryId,
            webhookId: target.id,
            event,
            payload: bodyObject,
            attempt,
            status: "delivered",
            responseStatus: res.status,
            errorMessage: null,
            nextRetryAt: null,
            deliveredAt: new Date(),
          });
          return {
            deliveryId,
            webhookId: target.id,
            delivered: true,
            attempts: attempt,
            responseStatus: res.status,
            errorMessage: null,
          };
        }

        lastError = `HTTP ${res.status}`;
        const canRetry = isRetryableStatus(res.status) && attempt < this.maxAttempts;
        const delayMs = canRetry ? this.baseDelayMs * 2 ** (attempt - 1) : 0;

        await this.store?.recordAttempt({
          deliveryId,
          webhookId: target.id,
          event,
          payload: bodyObject,
          attempt,
          status: canRetry ? "pending" : "failed",
          responseStatus: res.status,
          errorMessage: lastError,
          nextRetryAt: canRetry ? new Date(Date.now() + delayMs) : null,
          deliveredAt: null,
        });

        if (!canRetry) {
          break;
        }
        if (delayMs > 0) {
          await this.sleepImpl(delayMs);
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Network delivery error";
        const canRetry = attempt < this.maxAttempts;
        const delayMs = canRetry ? this.baseDelayMs * 2 ** (attempt - 1) : 0;

        await this.store?.recordAttempt({
          deliveryId,
          webhookId: target.id,
          event,
          payload: bodyObject,
          attempt,
          status: canRetry ? "pending" : "failed",
          responseStatus: lastStatus,
          errorMessage: lastError,
          nextRetryAt: canRetry ? new Date(Date.now() + delayMs) : null,
          deliveredAt: null,
        });

        if (!canRetry) {
          break;
        }
        if (delayMs > 0) {
          await this.sleepImpl(delayMs);
        }
      }
    }

    return {
      deliveryId,
      webhookId: target.id,
      delivered: false,
      attempts: this.maxAttempts,
      responseStatus: lastStatus,
      errorMessage: lastError,
    };
  }

  public async dispatch(
    orgId: string,
    event: WebhookEvent,
    payload: Record<string, unknown>,
    explicitTargets?: WebhookTarget[]
  ): Promise<{
    attempted: number;
    delivered: number;
    failed: number;
    results: WebhookDeliveryResult[];
  }> {
    const rawTargets =
      explicitTargets ?? (this.store?.listTargets ? await this.store.listTargets(orgId, event) : []);
    const targets = rawTargets.filter(
      (t) =>
        t.active &&
        t.orgId === orgId &&
        (t.events.length === 0 || t.events.includes(event) || t.events.includes("*"))
    );

    const results: WebhookDeliveryResult[] = [];
    for (const target of targets) {
      results.push(await this.deliverOne(target, event, payload));
    }
    const delivered = results.filter((r) => r.delivered).length;
    return {
      attempted: results.length,
      delivered,
      failed: results.length - delivered,
      results,
    };
  }
}
