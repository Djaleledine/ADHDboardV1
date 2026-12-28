import crypto from "node:crypto";
import { z } from "zod";
import { signShareToken } from "@/lib/auth/jwt";
import { authErrorResponse } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";
import { renderGuestOtpEmailTemplate, sendEuEmail } from "@/lib/email/eu-mailer";
import { checkRateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OTP_TTL_MINUTES = 10;
const GUEST_VIEWER_TTL_SEC = 2 * 3600;

const OtpBodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("request"),
    shareTokenId: z.string().uuid(),
    email: z.string().trim().email().max(254),
    locale: z.enum(["en", "fr", "de", "es", "nl"]).optional(),
  }),
  z.object({
    action: z.literal("verify"),
    challengeId: z.string().uuid(),
    shareTokenId: z.string().uuid(),
    email: z.string().trim().email().max(254),
    code: z.string().trim().regex(/^\d{6}$/, "OTP code must be 6 digits"),
  }),
]);

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

function hashGuestOtp(shareTokenId: string, email: string, code: string): string {
  return crypto
    .createHash("sha256")
    .update(`${shareTokenId}:${email.toLowerCase().trim()}:${code}`, "utf8")
    .digest("hex");
}

function equalHexHashes(expectedHex: string, actualHex: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(expectedHex) || !/^[0-9a-f]{64}$/i.test(actualHex)) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(expectedHex, "hex"),
    Buffer.from(actualHex, "hex")
  );
}

export async function POST(
  req: Request,
  context: { params: Promise<{ boardId: string }> }
): Promise<Response> {
  const { boardId } = await context.params;
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return Response.json(
      { error: "invalid_json", message: "Invalid JSON body" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const parsed = OtpBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_input", message: parsed.error.issues[0]?.message ?? "Invalid OTP request" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const data = parsed.data;
  const email = data.email.toLowerCase();
  const ip = getClientIp(req);

  try {
    const { pool } = getDbClient();

    // Verify the share token belongs to this board and is still active
  const shareRes = await pool.query<{
    id: string;
    board_id: string;
    board_title: string;
    expires_at: string | Date;
    revoked_at: string | Date | null;
    watermark_enabled: boolean;
    allow_export: boolean;
  }>(
    `SELECT st.id, st.board_id, b.title AS board_title, st.expires_at, st.revoked_at,
            st.watermark_enabled, st.allow_export
     FROM board_share_tokens st
     JOIN boards b ON b.id = st.board_id
     WHERE st.id = $1 AND (b.id::text = $2 OR b.room_id = $2)
       AND b.archived_at IS NULL
     LIMIT 1`,
    [data.shareTokenId, boardId]
  );

  const share = shareRes.rows[0];
  if (
    !share ||
    share.revoked_at !== null ||
    new Date(share.expires_at).getTime() <= Date.now()
  ) {
    return Response.json(
      { error: "invalid_share", message: "Share link is expired or revoked" },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (data.action === "request") {
    const rl = await checkRateLimit(`otp-req:${ip}:${email}`, 5, 10 * 60_000);
    if (!rl.allowed) {
      return Response.json(
        { error: "rate_limited", message: "Too many OTP requests. Please wait a few minutes." },
        { status: 429, headers: { "Cache-Control": "no-store" } }
      );
    }

    const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
    const codeHash = hashGuestOtp(share.id, email, code);
    const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60_000);

    const inserted = await pool.query<{ id: string }>(
      `INSERT INTO guest_otp_challenges (share_token_id, email, code_hash, expires_at)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [share.id, email, codeHash, expiresAt.toISOString()]
    );
    const challenge = inserted.rows[0];
    if (!challenge) {
      return Response.json(
        { error: "db_error", message: "Failed to create OTP challenge" },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }

    const rendered = renderGuestOtpEmailTemplate({
      code,
      boardTitle: share.board_title,
      expiresMinutes: OTP_TTL_MINUTES,
      locale: data.locale,
    });
    await sendEuEmail({
      to: email,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      locale: data.locale,
      tags: ["guest-otp"],
    });

    return Response.json(
      {
        sent: true,
        challengeId: challenge.id,
        expiresAt: expiresAt.toISOString(),
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  }

  // Step 2: verify OTP atomically
  const rl = await checkRateLimit(`otp-ver:${ip}:${email}`, 10, 10 * 60_000);
  if (!rl.allowed) {
    return Response.json(
      { error: "rate_limited", message: "Too many verification attempts. Please wait." },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  const attemptRes = await pool.query<{
    id: string;
    code_hash: string;
    attempts: number;
    max_attempts: number;
  }>(
    `UPDATE guest_otp_challenges
     SET attempts = attempts + 1
     WHERE id = $1
       AND share_token_id = $2
       AND email = $3
       AND verified_at IS NULL
       AND expires_at > now()
       AND attempts < max_attempts
     RETURNING id, code_hash, attempts, max_attempts`,
    [data.challengeId, share.id, email]
  );

  const challenge = attemptRes.rows[0];
  if (!challenge) {
    return Response.json(
      { error: "invalid_or_expired_otp", message: "Verification code expired, already used, or locked" },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  const expectedHash = hashGuestOtp(share.id, email, data.code);
  if (!equalHexHashes(challenge.code_hash, expectedHash)) {
    return Response.json(
      {
        error: "invalid_otp_code",
        message: "Incorrect verification code",
        remainingAttempts: Math.max(0, challenge.max_attempts - challenge.attempts),
      },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  const markVerified = await pool.query<{ id: string }>(
    `UPDATE guest_otp_challenges
     SET verified_at = now()
     WHERE id = $1 AND verified_at IS NULL
     RETURNING id`,
    [challenge.id]
  );
  if (!markVerified.rows[0]) {
    return Response.json(
      { error: "otp_already_used", message: "Verification code has already been redeemed" },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  const shareExpSec = Math.floor(new Date(share.expires_at).getTime() / 1000);
  const viewerExpSec = Math.min(
    shareExpSec,
    Math.floor(Date.now() / 1000) + GUEST_VIEWER_TTL_SEC
  );
  const token = await signShareToken({
    shareId: share.id,
    boardId: share.board_id,
    exp: viewerExpSec,
  });

    return Response.json(
      {
        verified: true,
        token,
        role: "viewer" as const,
        watermarkEmail: email,
        watermarkEnabled: share.watermark_enabled,
        allowExport: share.allow_export,
        expiresAt: new Date(viewerExpSec * 1000).toISOString(),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const res = authErrorResponse(err);
    res.headers.set("Cache-Control", "no-store");
    return res;
  }
}
