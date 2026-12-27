import { authErrorResponse, requireBoardPermission } from "@/lib/auth/session";
import { getDbClient, isUuid, publishControlEvent } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ boardId: string; shareId: string }> }
): Promise<Response> {
  try {
    const { boardId, shareId } = await context.params;
    if (!isUuid(shareId)) {
      return Response.json(
        { error: "invalid_share_id", message: "Share ID must be a valid UUID" },
        { status: 400 }
      );
    }

    const { board } = await requireBoardPermission(req, boardId, "board:share");
    const { pool } = getDbClient();

    const res = await pool.query<{ id: string; revoked_at: string }>(
      `UPDATE board_share_tokens
       SET revoked_at = COALESCE(revoked_at, NOW())
       WHERE id = $1 AND board_id = $2
       RETURNING id, revoked_at`,
      [shareId, board.id]
    );

    const row = res.rows[0];
    if (!row) {
      return Response.json(
        { error: "share_not_found", message: "Share token not found for this board" },
        { status: 404 }
      );
    }

    // Broadcast live revocation so active WebSockets holding this shareId close with 4403.
    const revocation = await publishControlEvent({
      type: "revoke_share",
      shareId: row.id,
    });

    return Response.json({
      ok: true,
      id: row.id,
      revokedAt: row.revoked_at,
      revocationBroadcast: revocation,
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}
