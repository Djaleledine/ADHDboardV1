import { authErrorResponse, isRequestSecure, requireSession } from "@/lib/auth/session";
import {
  buildRegistrationOptions,
  mintPasskeyChallengeCookie,
  resolveRpConfig,
} from "@/lib/auth/webauthn";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    const { pool } = getDbClient();
    const rp = resolveRpConfig(req);

    const credsRes = await pool.query<{
      credential_id: string;
      transports: string[] | null;
    }>(
      `SELECT credential_id, transports
       FROM webauthn_credentials
       WHERE user_id = $1`,
      [session.userId]
    );

    const { challenge, setCookieHeader } = mintPasskeyChallengeCookie({
      purpose: "register",
      rpId: rp.rpId,
      origin: rp.origin,
      userId: session.userId,
      email: session.email,
      secure: isRequestSecure(req),
    });

    const options = buildRegistrationOptions({
      challenge,
      rp,
      userId: session.userId,
      email: session.email,
      displayName: session.name,
      excludeCredentials: credsRes.rows.map((r) => ({
        id: r.credential_id,
        transports: r.transports ?? undefined,
      })),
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
