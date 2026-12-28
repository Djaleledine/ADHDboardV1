import crypto from "node:crypto";
import { effectiveBoardRole, hasPermission, isValidRole } from "@velocanvas/db";
import { z } from "zod";
import { authErrorResponse, requireSession } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TICKET_TTL_SEC = 60;

const claimBodySchema = z
  .object({
    pairingCode: z.string().trim().min(16).max(256).optional(),
    code: z.string().trim().min(16).max(256).optional(),
  })
  .refine((data) => Boolean(data.pairingCode || data.code), {
    message: "pairingCode is required",
  });

function getTicketSecret(): string {
  return (process.env.TICKET_SECRET ?? process.env.SYNC_SERVER_SECRET ?? "").trim();
}

/**
 * Claims a single-use 120s QR pairing link for an authenticated mobile PWA user,
 * verifies board membership inside the same transaction so unauthorized callers
 * cannot burn a victim's link, marks `consumed_at = now()`, and mints a single-use
 * HMAC-SHA256 `v1.` WebSocket ticket matching `apps/sync-server/src/auth.ts`.
 */
export async function POST(req: Request): Promise<Response> {
  let client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>; release: () => void } | null = null;

  try {
    const session = await requireSession(req);
    const raw = await req.json().catch(() => null);
    const parsed = claimBodySchema.safeParse(raw);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_request", message: "A valid pairingCode is required." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const ticketSecret = getTicketSecret();
    if (!ticketSecret) {
      return Response.json(
        {
          error: "ticket_secret_unconfigured",
          message: "TICKET_SECRET or SYNC_SERVER_SECRET must be configured",
        },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    const pairingCode = (parsed.data.pairingCode ?? parsed.data.code ?? "").trim();
    const tokenHash = crypto.createHash("sha256").update(pairingCode, "utf8").digest("hex");

    const { pool } = getDbClient();
    const pgClient = await pool.connect();
    client = pgClient as unknown as {
      query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>;
      release: () => void;
    };

    await pgClient.query("BEGIN");

    const pairingRes = await pgClient.query<{
      id: string;
      board_id: string;
      room_id: string;
      user_id: string;
      device_label: string | null;
      expires_at: string | Date;
      consumed_at: string | Date | null;
      revoked_at: string | Date | null;
      board_title: string;
      board_visibility: string;
      org_role: string | null;
      board_role: string | null;
    }>(
      `SELECT cp.id,
              cp.board_id,
              cp.room_id,
              cp.user_id,
              cp.device_label,
              cp.expires_at,
              cp.consumed_at,
              cp.revoked_at,
              b.title AS board_title,
              b.visibility AS board_visibility,
              om.role AS org_role,
              bm.role AS board_role
       FROM companion_pairings cp
       JOIN boards b ON b.id = cp.board_id AND b.archived_at IS NULL
       LEFT JOIN org_memberships om ON om.org_id = b.org_id AND om.user_id = $2
       LEFT JOIN board_memberships bm ON bm.board_id = b.id AND bm.user_id = $2
       WHERE cp.token_hash = $1
       FOR UPDATE OF cp`,
      [tokenHash, session.userId],
    );

    const row = pairingRes.rows[0];
    if (
      !row ||
      row.consumed_at !== null ||
      row.revoked_at !== null ||
      new Date(row.expires_at).getTime() <= Date.now()
    ) {
      await pgClient.query("ROLLBACK");
      return Response.json(
        {
          error: "invalid_or_expired_pairing",
          message: "Pairing link is expired, revoked, or already used.",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }

    const orgRole = row.org_role && isValidRole(row.org_role) ? row.org_role : null;
    const boardRole = row.board_role && isValidRole(row.board_role) ? row.board_role : null;
    const role =
      row.board_visibility === "private" && !boardRole && orgRole !== "owner" && orgRole !== "admin"
        ? null
        : effectiveBoardRole(orgRole, boardRole);

    if (!role || !hasPermission(role, "board:read")) {
      await pgClient.query("ROLLBACK");
      return Response.json(
        {
          error: "forbidden",
          message: "You do not have permission to access this board.",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }

    // Consume pairing atomically inside transaction
    const consumedRes = await pgClient.query<{ id: string }>(
      `UPDATE companion_pairings
       SET consumed_at = now()
       WHERE token_hash = $1
         AND consumed_at IS NULL
         AND revoked_at IS NULL
         AND expires_at > now()
       RETURNING id`,
      [tokenHash],
    );

    if (!consumedRes.rows[0]) {
      await pgClient.query("ROLLBACK");
      return Response.json(
        {
          error: "invalid_or_expired_pairing",
          message: "Pairing link has already been consumed.",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const expSec = nowSec + TICKET_TTL_SEC;
    const jti = crypto.randomUUID();
    const ticketExpiresAt = new Date(expSec * 1000);

    await pgClient.query(
      `INSERT INTO ws_tickets (jti, user_id, board_id, room_id, role, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [jti, session.userId, row.board_id, row.room_id, role, ticketExpiresAt.toISOString()],
    );

    await pgClient.query("COMMIT");

    const payload = {
      jti,
      sub: session.userId,
      roomId: row.board_id,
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
    const wsTicket = `${signingInput}.${sigB64}`;

    const syncWsBase = (
      process.env.NEXT_PUBLIC_SYNC_WS_URL?.trim() || "ws://localhost:4444"
    ).replace(/\/+$/, "");
    const wsUrl = `${syncWsBase}/rooms/${encodeURIComponent(row.board_id)}`;

    return Response.json(
      {
        boardId: row.board_id,
        roomId: row.room_id,
        boardTitle: row.board_title,
        pcClientId: row.device_label ?? row.user_id,
        role,
        wsTicket,
        wsUrl,
        expiresAt: ticketExpiresAt.toISOString(),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }
    return authErrorResponse(err);
  } finally {
    if (client) {
      client.release();
    }
  }
}
