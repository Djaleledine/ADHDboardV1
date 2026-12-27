import crypto from "node:crypto";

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

interface NodemailerTransportLike {
  sendMail(message: {
    from: string;
    to: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<unknown>;
}

/**
 * Sends a magic-link email over SMTP via `nodemailer` when `SMTP_URL` is configured.
 * Outside production, logs the link destination without leaking tokens in production.
 */
export async function sendMagicLinkEmail(params: {
  to: string;
  verifyUrl: string;
  expiresMinutes?: number;
}): Promise<{ delivered: boolean; mode: "smtp" | "dev-log" }> {
  const smtpUrl = process.env.SMTP_URL?.trim();
  const smtpFrom = process.env.SMTP_FROM?.trim() || "no-reply@velocanvas.local";
  const expiresMinutes = params.expiresMinutes ?? 15;

  if (!smtpUrl) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("SMTP_URL must be configured to send magic-link emails in production");
    }
    console.info(
      `[velocanvas-auth] Magic link generated for ${params.to} (expires in ${expiresMinutes}m): ${params.verifyUrl}`
    );
    return { delivered: true, mode: "dev-log" };
  }

  const moduleName = "nodemailer";
  const mod = (await import(/* webpackIgnore: true */ moduleName)) as {
    default?: { createTransport(url: string): NodemailerTransportLike };
    createTransport?: (url: string) => NodemailerTransportLike;
  };
  const createTransport = mod.createTransport ?? mod.default?.createTransport;
  if (!createTransport) {
    throw new Error("nodemailer package is required when SMTP_URL is configured");
  }

  const escapedUrl = params.verifyUrl
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const transport = createTransport(smtpUrl);
  await transport.sendMail({
    from: smtpFrom,
    to: params.to,
    subject: "Sign in to VeloCanvas",
    text: `Click the link below to sign in to VeloCanvas. This link expires in ${expiresMinutes} minutes and can only be used once:\n\n${params.verifyUrl}`,
    html: `<p>Click the link below to sign in to <strong>VeloCanvas</strong>.</p><p><a href="${escapedUrl}">Sign in to VeloCanvas</a></p><p>This link expires in ${expiresMinutes} minutes and can only be used once.</p>`,
  });

  return { delivered: true, mode: "smtp" };
}
