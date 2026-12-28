import crypto from "node:crypto";
import { authErrorResponse, requireBoardPermission } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TICKET_TTL_SEC = 60;

/**
 * Mints a short-lived (60s), single-use HMAC-SHA256 WebSocket ticket (`v1.<payload>.<sig>`)
 * matching `apps/sync-server/src/auth.ts`'s `verifyWsTicket` and records the `jti`
 * in `ws_tickets` so `sync-server` consumes it atomically on WS upgrade.
 */
export async function POST(
  req: Request,
  context: { params: Promise<{ boardId: string }> }
): Promise<Response> {
  try {
    const { boardId } = await context.params;
    const { session, role, board } = await requireBoardPermission(req, boardId, "board:read");

    const ticketSecret = (
      process.env.TICKET_SECRET ??
      process.env.SYNC_SERVER_SECRET ??
      ""
    ).trim();
    if (!ticketSecret) {
      return Response.json(
        {
          error: "ticket_secret_unconfigured",
          message: "TICKET_SECRET or SYNC_SERVER_SECRET must be configured",
        },
        { status: 503 }
      );
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const expSec = nowSec + TICKET_TTL_SEC;
    const jti = crypto.randomUUID();
    const expiresAt = new Date(expSec * 1000);

    const { pool } = getDbClient();
    await pool.query(
      `INSERT INTO ws_tickets (jti, user_id, board_id, room_id, role, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [jti, session.userId, board.id, board.roomId, role, expiresAt.toISOString()]
    );

    const payload = {
      jti,
      sub: session.userId,
      roomId: board.id,
      role,
      iat: nowSec,
      exp: expSec,
    };
    const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
    const signingInput = `v1.${payloadB64}`;
    const sigB64 = crypto
      .createHmac("sha256", ticketSecret)
      .update(signingInput, "utf8")
      .digest("base64url");
    const ticket = `${signingInput}.${sigB64}`;

    const syncWsBase = (
      process.env.NEXT_PUBLIC_SYNC_WS_URL?.trim() || "ws://localhost:4444"
    ).replace(/\/+$/, "");
    const wsUrl = `${syncWsBase}/rooms/${encodeURIComponent(board.id)}`;

    return Response.json(
      {
        ticket,
        role,
        roomId: board.id,
        boardId: board.id,
        expiresAt: expiresAt.toISOString(),
        wsUrl,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
