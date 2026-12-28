import crypto from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { BoardRole, WsTicketPayload } from "@velocanvas/sync";

export const VALID_BOARD_ROLES: ReadonlySet<BoardRole> = new Set<BoardRole>([
  "owner",
  "admin",
  "editor",
  "commenter",
  "viewer",
]);

export interface IssuedWsTicket {
  ticket: string;
  payload: WsTicketPayload;
  expiresAt: number;
}

export interface VerifyWsTicketOptions {
  replayCache?: TicketReplayCache;
  consumeJti?: boolean;
  expectedRoomId?: string;
  nowSec?: number;
}

export interface ShareTokenClaims {
  shareId: string;
  boardId: string;
  role: "viewer";
  iat?: number;
  exp: number;
}

export interface PgQueryClientLike {
  query<R = Record<string, unknown>>(
    text: string,
    values?: unknown[]
  ): Promise<{ rows: R[]; rowCount?: number | null }>;
}

/**
 * Constant-time string comparison that hides length differences by hashing both
 * inputs with SHA-256 prior to calling crypto.timingSafeEqual.
 */
export function timingSafeEqualStr(a: string, b: string): boolean {
  const digestA = crypto.createHash("sha256").update(a, "utf8").digest();
  const digestB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

/**
 * Bounded single-use JTI replay cache with lazy expiration pruning.
 */
export class TicketReplayCache {
  private readonly used = new Map<string, number>();
  private readonly maxEntries: number;
  private opsSincePrune = 0;

  constructor(maxEntries = 50_000) {
    this.maxEntries = Math.max(100, maxEntries);
  }

  public get size(): number {
    return this.used.size;
  }

  public has(jti: string, nowSec = Math.floor(Date.now() / 1000)): boolean {
    const exp = this.used.get(jti);
    if (exp === undefined) return false;
    if (exp <= nowSec) {
      this.used.delete(jti);
      return false;
    }
    return true;
  }

  /**
   * Atomically marks a ticket JTI as consumed.
   * Returns false if expired or already seen (replay).
   */
  public consume(jti: string, expUnixSec: number, nowSec = Math.floor(Date.now() / 1000)): boolean {
    if (!jti || expUnixSec <= nowSec) return false;

    this.opsSincePrune += 1;
    if (this.opsSincePrune >= 512 || this.used.size >= this.maxEntries) {
      this.prune(nowSec);
    }

    const existingExp = this.used.get(jti);
    if (existingExp !== undefined && existingExp > nowSec) {
      return false;
    }

    if (this.used.size >= this.maxEntries) {
      const oldestKey = this.used.keys().next().value;
      if (oldestKey !== undefined) {
        this.used.delete(oldestKey);
      }
    }

    this.used.set(jti, expUnixSec);
    return true;
  }

  public prune(nowSec = Math.floor(Date.now() / 1000)): number {
    this.opsSincePrune = 0;
    let removed = 0;
    for (const [jti, exp] of this.used) {
      if (exp <= nowSec) {
        this.used.delete(jti);
        removed += 1;
      }
    }
    return removed;
  }

  public clear(): void {
    this.used.clear();
  }
}

function hmacSignBase64Url(input: string, secret: string): Buffer {
  return crypto.createHmac("sha256", secret).update(input, "utf8").digest();
}

/**
 * Mints a short-lived HMAC-SHA256 WebSocket ticket (`v1.<payload>.<sig>`).
 */
export function issueWsTicket(
  input: Omit<WsTicketPayload, "iat" | "exp" | "jti"> & { jti?: string },
  secret: string,
  ttlSec = 120,
  nowSec = Math.floor(Date.now() / 1000)
): IssuedWsTicket {
  if (!secret) {
    throw new Error("TICKET_SECRET must not be empty");
  }
  if (!input.roomId || typeof input.roomId !== "string") {
    throw new Error("Ticket roomId must be a non-empty string");
  }
  if (!VALID_BOARD_ROLES.has(input.role)) {
    throw new Error(`Invalid board role: ${String(input.role)}`);
  }
  const safeTtl = Math.max(1, Math.min(600, Math.floor(ttlSec)));
  const payload: WsTicketPayload = {
    jti: input.jti || crypto.randomUUID(),
    sub: input.sub || "anonymous",
    roomId: input.roomId,
    role: input.role,
    iat: nowSec,
    exp: nowSec + safeTtl,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signingInput = `v1.${payloadB64}`;
  const sigB64 = hmacSignBase64Url(signingInput, secret).toString("base64url");
  return {
    ticket: `${signingInput}.${sigB64}`,
    payload,
    expiresAt: payload.exp * 1000,
  };
}

/**
 * Convenience wrapper returning the signed ticket string (`v1.<payload>.<sig>`).
 */
export function signWsTicket(
  payload: Omit<WsTicketPayload, "iat" | "exp" | "jti">,
  secret: string,
  ttlSec = 120
): string {
  return issueWsTicket(payload, secret, ttlSec).ticket;
}

/**
 * Verifies an HMAC-SHA256 WS ticket.
 * By default `consumeJti` is false so HTTP blob endpoints can validate an
 * unexpired ticket without burning the single-use JTI needed for WS upgrade.
 */
export function verifyWsTicket(
  token: string,
  secret: string,
  options: VerifyWsTicketOptions = {}
): WsTicketPayload | null {
  if (!token || !secret || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [version, payloadB64, sigB64] = parts;
  if (version !== "v1" || !payloadB64 || !sigB64) return null;

  const signingInput = `${version}.${payloadB64}`;
  const expectedSig = hmacSignBase64Url(signingInput, secret);
  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(sigB64, "base64url");
  } catch {
    return null;
  }
  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const obj = parsed as Partial<WsTicketPayload>;

  if (
    typeof obj.jti !== "string" ||
    obj.jti.length === 0 ||
    typeof obj.sub !== "string" ||
    obj.sub.length === 0 ||
    typeof obj.roomId !== "string" ||
    obj.roomId.length === 0 ||
    typeof obj.role !== "string" ||
    !VALID_BOARD_ROLES.has(obj.role as BoardRole) ||
    typeof obj.iat !== "number" ||
    !Number.isFinite(obj.iat) ||
    typeof obj.exp !== "number" ||
    !Number.isFinite(obj.exp)
  ) {
    return null;
  }

  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  if (obj.exp <= nowSec) return null;
  if (obj.iat > nowSec + 60) return null;

  if (options.expectedRoomId !== undefined && obj.roomId !== options.expectedRoomId) {
    return null;
  }

  if (options.consumeJti && options.replayCache) {
    if (!options.replayCache.consume(obj.jti, obj.exp, nowSec)) {
      return null;
    }
  }

  return obj as WsTicketPayload;
}

/**
 * Verifies an Ed25519 (EdDSA) share-link JWT strictly scoped to `role: "viewer"`.
 * Rejects algorithm confusion (`none`, `HS256`, etc.) and any elevated role.
 */
export function verifyShareJwt(
  token: string,
  publicKeyPem: string,
  nowSec = Math.floor(Date.now() / 1000)
): ShareTokenClaims | null {
  if (!token || !publicKeyPem || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  let header: { alg?: unknown; typ?: unknown };
  try {
    header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8")) as {
      alg?: unknown;
      typ?: unknown;
    };
  } catch {
    return null;
  }
  if (!header || header.alg !== "EdDSA") {
    return null;
  }

  let sigBuf: Buffer;
  try {
    sigBuf = Buffer.from(sigB64, "base64url");
  } catch {
    return null;
  }

  try {
    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "utf8");
    const valid = crypto.verify(null, signingInput, publicKeyPem, sigBuf);
    if (!valid) return null;
  } catch {
    return null;
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }

  if (
    typeof payload.shareId !== "string" ||
    payload.shareId.length === 0 ||
    typeof payload.boardId !== "string" ||
    payload.boardId.length === 0 ||
    payload.role !== "viewer" ||
    typeof payload.exp !== "number" ||
    !Number.isFinite(payload.exp) ||
    payload.exp <= nowSec
  ) {
    return null;
  }

  if (typeof payload.nbf === "number" && payload.nbf > nowSec + 30) {
    return null;
  }

  return {
    shareId: payload.shareId,
    boardId: payload.boardId,
    role: "viewer",
    iat: typeof payload.iat === "number" ? payload.iat : undefined,
    exp: payload.exp,
  };
}

/**
 * Atomically consumes a one-time WS ticket in PostgreSQL (Milestone 2 SaaS mode).
 */
export async function consumeWsTicket(
  pool: PgQueryClientLike,
  jti: string,
  boardId: string
): Promise<{ userId: string; role: BoardRole } | null> {
  if (!jti || !boardId) return null;
  const result = await pool.query<{ user_id: string; role: string }>(
    `UPDATE ws_tickets
     SET consumed_at = NOW()
     WHERE jti = $1
       AND board_id = $2
       AND consumed_at IS NULL
       AND expires_at > NOW()
     RETURNING user_id, role`,
    [jti, boardId]
  );
  const row = result.rows[0];
  if (!row || !VALID_BOARD_ROLES.has(row.role as BoardRole)) return null;
  return { userId: row.user_id, role: row.role as BoardRole };
}

/**
 * Checks whether a revocable share token is currently active in PostgreSQL.
 */
export async function isShareTokenActive(
  pool: PgQueryClientLike,
  shareId: string,
  boardId: string
): Promise<boolean> {
  if (!shareId || !boardId) return false;
  const result = await pool.query<{ exists: number }>(
    `SELECT 1 AS exists
     FROM board_share_tokens
     WHERE id = $1
       AND board_id = $2
       AND revoked_at IS NULL
       AND expires_at > NOW()
     LIMIT 1`,
    [shareId, boardId]
  );
  return result.rows.length > 0;
}

/**
 * Normalizes a comma-separated ALLOWED_ORIGINS env value, stripping wildcard `*`.
 */
export function parseAllowedOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  const normalized: string[] = [];
  for (const entry of raw.split(",")) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    if (trimmed === "*") {
      console.warn("[velocanvas-sync] Ignoring wildcard '*' in ALLOWED_ORIGINS for security");
      continue;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
      if (parsed.origin !== "null" && !normalized.includes(parsed.origin)) {
        normalized.push(parsed.origin);
      }
    } catch {
      console.warn(`[velocanvas-sync] Ignoring invalid origin in ALLOWED_ORIGINS: ${trimmed}`);
    }
  }
  return normalized;
}

/**
 * Exact origin check against an explicit allowlist. Never accepts wildcard `*`.
 */
export function isOriginAllowed(
  origin: string | undefined,
  allowlist: readonly string[],
  allowEmpty = false
): boolean {
  if (!origin || origin.trim() === "") {
    return allowEmpty;
  }
  let normalizedOrigin: string;
  try {
    const parsed = new URL(origin.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    if (parsed.origin === "null") return false;
    normalizedOrigin = parsed.origin;
  } catch {
    return false;
  }

  for (const allowed of allowlist) {
    if (allowed === "*") continue;
    try {
      const allowedUrl = new URL(allowed);
      if (allowedUrl.origin === normalizedOrigin) {
        return true;
      }
    } catch {
      if (allowed.trim().replace(/\/+$/, "").toLowerCase() === normalizedOrigin.toLowerCase()) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Extracts a bearer token from an HTTP Authorization header, if present.
 */
export function extractBearerToken(req: IncomingMessage): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== "string") return null;
  const match = header.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1]! : null;
}
