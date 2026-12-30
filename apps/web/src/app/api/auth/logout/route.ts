import { verifySessionToken } from "@/lib/auth/jwt";
import {
  appendClearSessionCookies,
  extractSessionToken,
  isRequestSecure,
  revokeSessionByJti,
} from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request): Promise<Response> {
  const token = extractSessionToken(req);
  if (token) {
    try {
      const claims = await verifySessionToken(token);
      await revokeSessionByJti(claims.jti);
    } catch {
      // Clear cookie regardless of token expiration or validity
    }
  }

  const headers = new Headers();
  headers.set("Cache-Control", "no-store");
  appendClearSessionCookies(headers, isRequestSecure(req));

  return Response.json(
    { ok: true },
    {
      status: 200,
      headers,
    }
  );
}
