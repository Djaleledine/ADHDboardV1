import crypto from "node:crypto";
import { renderMagicLinkEmailTemplate, sendEuEmail } from "../email/eu-mailer.js";

export const DEFAULT_MAGIC_LINK_TTL_MS = 15 * 60 * 1000; // 15 minutes

export interface MagicLinkTokenBundle {
  rawToken: string;
  tokenHash: string;
  expiresAt: Date;
}

export interface PgQueryRunner {
  query<R = Record<string, unknown>>(
    text: string,
    values?: unknown[]
  ): Promise<{ rows: R[]; rowCount?: number | null }>;
}

export interface ConsumedMagicLink {
  id: string;
  email: string;
  redirectTo: string | null;
}

/**
 * Computes the SHA-256 hex digest stored in `magic_link_tokens.token_hash`.
 */
export function hashMagicLinkToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

/**
 * Mints a 256-bit random magic-link token returning both the raw token (sent by email)
 * and the SHA-256 hash (persisted in Postgres; raw token is never stored).
 */
export function createMagicLinkToken(
  ttlMs = DEFAULT_MAGIC_LINK_TTL_MS,
  nowMs = Date.now()
): MagicLinkTokenBundle {
  const safeTtlMs = Math.max(60_000, Math.min(60 * 60 * 1000, Math.floor(ttlMs)));
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashMagicLinkToken(rawToken);
  return {
    rawToken,
    tokenHash,
    expiresAt: new Date(nowMs + safeTtlMs),
  };
}

/**
 * Constant-time verification of a raw magic-link token against its stored SHA-256 hex hash.
 */
export function verifyMagicLinkHash(rawToken: string, storedHashHex: string): boolean {
  if (!rawToken || !storedHashHex) return false;
  const cleaned = storedHashHex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(cleaned)) return false;
  const expected = crypto.createHash("sha256").update(rawToken, "utf8").digest();
  const actual = Buffer.from(cleaned, "hex");
  if (expected.byteLength !== actual.byteLength) return false;
  return crypto.timingSafeEqual(expected, actual);
}

/**
 * Validates that a post-login redirect target is strictly a safe relative path.
 */
export function sanitizeRelativeRedirect(raw: string | null | undefined, fallback = "/"): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  if (/[\r\n]/.test(trimmed)) return fallback;
  return trimmed;
}

/**
 * Mints and persists a hashed single-use magic-link record in PostgreSQL.
 */
export async function mintMagicLinkRecord(
  pool: PgQueryRunner,
  email: string,
  redirectTo?: string | null,
  ttlMs = DEFAULT_MAGIC_LINK_TTL_MS
): Promise<MagicLinkTokenBundle> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes("@")) {
    throw new Error("Valid email address is required");
  }
  const bundle = createMagicLinkToken(ttlMs);
  const safeRedirect = sanitizeRelativeRedirect(redirectTo, "/");

  await pool.query(
    `INSERT INTO magic_link_tokens (email, token_hash, redirect_to, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [normalizedEmail, bundle.tokenHash, safeRedirect, bundle.expiresAt.toISOString()]
  );

  return bundle;
}

/**
 * Atomically consumes a single-use magic-link token in PostgreSQL.
 * Returns null if missing, expired, or already used (prevents replay/race conditions).
 */
export async function consumeMagicLinkToken(
  pool: PgQueryRunner,
  rawToken: string
): Promise<ConsumedMagicLink | null> {
  if (!rawToken || rawToken.length < 16) return null;
  const tokenHash = hashMagicLinkToken(rawToken);
  const result = await pool.query<{
    id: string;
    email: string;
    redirect_to: string | null;
  }>(
    `UPDATE magic_link_tokens
     SET used_at = NOW()
     WHERE token_hash = $1
       AND used_at IS NULL
       AND expires_at > NOW()
     RETURNING id, email, redirect_to`,
    [tokenHash]
  );

  const row = result.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    redirectTo: sanitizeRelativeRedirect(row.redirect_to, "/"),
  };
}

/**
 * Sends a localized magic-link email via the Brevo EU REST API (`eu-mailer.ts`).
 * Falls back to console logging outside production when `BREVO_API_KEY` is not set.
 */
export async function sendMagicLinkEmail(params: {
  to: string;
  verifyUrl: string;
  expiresMinutes?: number;
  locale?: string | null;
}): Promise<{ delivered: boolean; mode: "brevo-eu" | "dev-log"; messageId?: string }> {
  const expiresMinutes = params.expiresMinutes ?? 15;
  const template = renderMagicLinkEmailTemplate({
    verifyUrl: params.verifyUrl,
    expiresMinutes,
    locale: params.locale,
  });

  if (!process.env.BREVO_API_KEY?.trim() && process.env.NODE_ENV !== "production") {
    console.info(
      `[velocanvas-auth] Magic link generated for ${params.to} (expires in ${expiresMinutes}m): ${params.verifyUrl}`
    );
  }

  return sendEuEmail({
    to: params.to,
    subject: template.subject,
    text: template.text,
    html: template.html,
    locale: params.locale,
    tags: ["auth", "magic-link"],
  });
}

