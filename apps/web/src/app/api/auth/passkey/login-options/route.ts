import { z } from "zod";
import { authErrorResponse, isRequestSecure } from "@/lib/auth/session";
import {
  buildAuthenticationOptions,
  mintPasskeyChallengeCookie,
  resolveRpConfig,
  type StoredWebAuthnCredentialDescriptor,
} from "@/lib/auth/webauthn";
import { getDbClient } from "@/lib/db";
import { checkRateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LoginOptionsSchema = z
  .object({
    email: z.string().trim().email().max(320).optional(),
  })
  .optional();

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(req: Request): Promise<Response> {
  const rl = await checkRateLimit(`auth:passkey-opts:${getClientIp(req)}`, 20, 60_000);
  if (!rl.allowed) {
    return Response.json(
      { error: "rate_limited", message: "Too many requests. Try again shortly." },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  const rawBody = await req.json().catch(() => ({}));
  const parsed = LoginOptionsSchema.safeParse(rawBody);
  const email = parsed.success && parsed.data?.email ? parsed.data.email.toLowerCase() : undefined;

  try {
    const rp = resolveRpConfig(req);
    let allowCredentials: StoredWebAuthnCredentialDescriptor[] = [];

    if (email) {
      const { pool } = getDbClient();
      const res = await pool.query<{ credential_id: string; transports: string[] | null }>(
        `SELECT wc.credential_id, wc.transports
         FROM webauthn_credentials wc
         JOIN users u ON u.id = wc.user_id
         WHERE u.email = $1 AND u.disabled_at IS NULL AND u.deleted_at IS NULL`,
        [email]
      );
      allowCredentials = res.rows.map((r) => ({
        id: r.credential_id,
        transports: r.transports ?? undefined,
      }));
    }

    const { challenge, setCookieHeader } = mintPasskeyChallengeCookie({
      purpose: "login",
      rpId: rp.rpId,
      origin: rp.origin,
      ...(email ? { email } : {}),
      secure: isRequestSecure(req),
    });

    const options = buildAuthenticationOptions({
      challenge,
      rpId: rp.rpId,
      allowCredentials,
    });

    return Response.json(options, {
      status: 200,
      headers: {
        "Set-Cookie": setCookieHeader,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}
