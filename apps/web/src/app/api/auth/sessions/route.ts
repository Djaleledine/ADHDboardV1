import { z } from "zod";
import { verifySessionToken } from "@/lib/auth/jwt";
import { authErrorResponse, requireSession } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RevokeSessionSchema = z.object({
  sessionId: z.string().trim().min(1).max(128),
});

export async function GET(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    const { pool } = getDbClient();

    let currentJti: string | null = null;
    try {
      const claims = await verifySessionToken(session.token);
      currentJti = claims.jti;
    } catch {
      currentJti = null;
    }

    const res = await pool.query<{
      id: string;
      jti: string;
      org_id: string | null;
      user_agent: string | null;
      ip_address: string | null;
      expires_at: string | Date;
      created_at: string | Date;
    }>(
      `SELECT id, jti, org_id, user_agent, ip_address, expires_at, created_at
       FROM sessions
       WHERE user_id = $1
         AND revoked_at IS NULL
         AND expires_at > NOW()
       ORDER BY created_at DESC`,
      [session.userId]
    );

    const sessions = res.rows.map((row) => ({
      id: row.id,
      orgId: row.org_id,
      userAgent: row.user_agent,
      ipAddress: row.ip_address,
      expiresAt: new Date(row.expires_at).toISOString(),
      createdAt: new Date(row.created_at).toISOString(),
      isCurrent: currentJti !== null && row.jti === currentJti,
    }));

    return Response.json(
      { sessions },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function DELETE(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    const { pool } = getDbClient();

    const url = new URL(req.url);
    let sessionId = url.searchParams.get("sessionId") ?? url.searchParams.get("id") ?? "";

    if (!sessionId) {
      const rawBody = await req.json().catch(() => null);
      const parsed = RevokeSessionSchema.safeParse(rawBody);
      if (!parsed.success) {
        return Response.json(
          { error: "invalid_input", message: "A valid sessionId is required" },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }
      sessionId = parsed.data.sessionId;
    }

    const res = await pool.query<{ id: string }>(
      `UPDATE sessions
       SET revoked_at = NOW()
       WHERE user_id = $1
         AND (id::text = $2 OR jti = $2)
         AND revoked_at IS NULL
       RETURNING id`,
      [session.userId, sessionId]
    );

    const revoked = res.rows[0];
    if (!revoked) {
      return Response.json(
        { error: "session_not_found", message: "Active session not found" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return Response.json(
      { ok: true, revokedSessionId: revoked.id },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
