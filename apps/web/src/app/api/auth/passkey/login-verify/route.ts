import { z } from "zod";
import { isValidRole, type OrgRole } from "@velocanvas/db";
import { DEFAULT_SESSION_TTL_SEC } from "@/lib/auth/jwt";
import {
  appendSessionCookies,
  authErrorResponse,
  isRequestSecure,
  issueSessionForUser,
} from "@/lib/auth/session";
import {
  buildClearPasskeyChallengeCookie,
  verifyAuthenticationAssertion,
  verifyPasskeyChallengeCookie,
} from "@/lib/auth/webauthn";
import { getDbClient } from "@/lib/db";
import { checkRateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LoginVerifySchema = z.object({
  id: z.string().trim().min(1).max(1024),
  response: z.object({
    clientDataJSON: z.string().min(1),
    authenticatorData: z.string().min(1),
    signature: z.string().min(1),
    userHandle: z.string().nullable().optional(),
  }),
});

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(req: Request): Promise<Response> {
  const rl = await checkRateLimit(`auth:passkey-verify:${getClientIp(req)}`, 10, 60_000);
  if (!rl.allowed) {
    return Response.json(
      { error: "rate_limited", message: "Too many sign-in attempts. Please wait a minute." },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  const clearCookie = buildClearPasskeyChallengeCookie(req);
  const tx = verifyPasskeyChallengeCookie(req.headers.get("cookie"), "login");
  if (!tx) {
    return Response.json(
      { error: "invalid_challenge", message: "Passkey login challenge is missing or expired" },
      { status: 400, headers: { "Set-Cookie": clearCookie, "Cache-Control": "no-store" } }
    );
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = LoginVerifySchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_input", message: "Malformed Passkey assertion payload" },
      { status: 400, headers: { "Set-Cookie": clearCookie, "Cache-Control": "no-store" } }
    );
  }

  try {
    const { pool } = getDbClient();
    const res = await pool.query<{
      cred_db_id: string;
      user_id: string;
      email: string;
      name: string;
      locale: string | null;
      disabled_at: string | Date | null;
      deleted_at: string | Date | null;
      public_key: Buffer | Uint8Array;
      counter: string | number;
    }>(
      `SELECT wc.id AS cred_db_id,
              wc.user_id,
              u.email,
              u.name,
              u.locale,
              u.disabled_at,
              u.deleted_at,
              wc.public_key,
              wc.counter
       FROM webauthn_credentials wc
       JOIN users u ON u.id = wc.user_id
       WHERE wc.credential_id = $1
       LIMIT 1`,
      [parsed.data.id]
    );

    const row = res.rows[0];
    if (!row || row.disabled_at || row.deleted_at) {
      return Response.json(
        { error: "invalid_credentials", message: "Passkey authentication failed" },
        { status: 401, headers: { "Set-Cookie": clearCookie, "Cache-Control": "no-store" } }
      );
    }

    const storedKeyB64 = Buffer.from(row.public_key).toString("base64url");
    const assertion = verifyAuthenticationAssertion({
      clientDataJSON: parsed.data.response.clientDataJSON,
      authenticatorData: parsed.data.response.authenticatorData,
      signature: parsed.data.response.signature,
      storedPublicKeySpkiBase64Url: storedKeyB64,
      storedSignCount: Number(row.counter ?? 0),
      expectedChallenge: tx.challenge,
      expectedOrigin: tx.origin,
      expectedRpId: tx.rpId,
    });

    if (!assertion.verified) {
      return Response.json(
        { error: "invalid_credentials", message: assertion.error || "Passkey verification failed" },
        { status: 401, headers: { "Set-Cookie": clearCookie, "Cache-Control": "no-store" } }
      );
    }

    await pool.query(
      `UPDATE webauthn_credentials
       SET counter = $2, last_used_at = NOW()
       WHERE id = $1`,
      [row.cred_db_id, assertion.newSignCount]
    );

    const memRes = await pool.query<{ org_id: string; role: string }>(
      `SELECT org_id, role FROM org_memberships WHERE user_id = $1 ORDER BY created_at ASC LIMIT 1`,
      [row.user_id]
    );
    const orgId = memRes.rows[0]?.org_id ?? null;
    const rawRole = memRes.rows[0]?.role;
    const role: OrgRole = rawRole && isValidRole(rawRole) ? rawRole : "viewer";

    const session = await issueSessionForUser({
      userId: row.user_id,
      email: row.email,
      name: row.name,
      orgId,
      role,
      req,
    });

    const headers = new Headers();
    headers.append("Set-Cookie", clearCookie);
    appendSessionCookies(headers, session.token, DEFAULT_SESSION_TTL_SEC, isRequestSecure(req));
    headers.set("Cache-Control", "no-store");

    return Response.json(
      {
        ok: true,
        user: {
          id: row.user_id,
          email: row.email,
          name: row.name,
          orgId,
          role,
          locale: row.locale ?? "en",
        },
        expiresAt: session.expiresAt.toISOString(),
      },
      { status: 200, headers }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
