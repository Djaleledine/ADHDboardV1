import { z } from "zod";
import {
  authErrorResponse,
  buildClearSessionCookie,
  isRequestSecure,
  requireSession,
} from "@/lib/auth/session";
import { getDbClient, publishControlEvent } from "@/lib/db";
import { eraseUserAccount, ErasureError } from "@/lib/privacy/erasure";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EraseAccountSchema = z.object({
  confirmEmail: z.string().trim().email().max(320),
});

function getClientIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return req.headers.get("x-real-ip")?.trim() || null;
}

export async function DELETE(req: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return Response.json(
      { error: "invalid_json", message: "Invalid JSON body" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const parsed = EraseAccountSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_input", message: "Please confirm your account email address to proceed." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const session = await requireSession(req);
    const { pool } = getDbClient();

    const receipt = await eraseUserAccount(pool, session.userId, parsed.data.confirmEmail, {
      ipAddress: getClientIp(req),
      userAgent: req.headers.get("user-agent")?.slice(0, 512) ?? null,
    });

    // Notify sync-server replicas to immediately drop live sockets for this user
    await publishControlEvent({ type: "revoke_user", userId: session.userId }).catch(() => undefined);

    return Response.json(
      { ok: true, receipt },
      {
        status: 200,
        headers: {
          "Set-Cookie": buildClearSessionCookie(isRequestSecure(req)),
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (err) {
    if (err instanceof ErasureError) {
      return Response.json(
        {
          error: err.code,
          message: err.message,
          ...(err.blockingOrgs ? { blockingOrgs: err.blockingOrgs } : {}),
        },
        { status: err.status, headers: { "Cache-Control": "no-store" } }
      );
    }
    return authErrorResponse(err);
  }
}
