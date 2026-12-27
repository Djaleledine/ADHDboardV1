import crypto from "node:crypto";
import * as Y from "yjs";
import { z } from "zod";
import { hasPermission, isValidRole } from "@velocanvas/db";
import { authErrorResponse, requireSession } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SNAPSHOT_BYTES = 15 * 1024 * 1024; // 15 MiB decoded limit

const ImportLocalBoardSchema = z.object({
  title: z.string().trim().min(1).max(200),
  workspaceId: z.string().uuid().optional(),
  companyTab: z
    .enum(["sales", "engineering", "product_ops", "agencies", "regulated_enterprise"])
    .default("engineering"),
  visibility: z.enum(["private", "workspace", "org"]).default("workspace"),
  snapshotBase64: z.string().min(1).max(Math.ceil((MAX_SNAPSHOT_BYTES * 4) / 3) + 16),
});

export async function POST(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return Response.json({ error: "invalid_json", message: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = ImportLocalBoardSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_input", message: "Valid title and snapshotBase64 are required" },
        { status: 400 }
      );
    }

    let snapshotBytes: Buffer;
    try {
      snapshotBytes = Buffer.from(parsed.data.snapshotBase64, "base64");
    } catch {
      return Response.json(
        { error: "invalid_snapshot", message: "snapshotBase64 is not valid base64" },
        { status: 400 }
      );
    }

    if (snapshotBytes.byteLength === 0 || snapshotBytes.byteLength > MAX_SNAPSHOT_BYTES) {
      return Response.json(
        { error: "invalid_snapshot_size", message: "Snapshot size out of allowed bounds" },
        { status: 400 }
      );
    }

    // Validate binary Yjs update integrity before persisting anything to Postgres.
    const testDoc = new Y.Doc();
    try {
      Y.applyUpdate(testDoc, new Uint8Array(snapshotBytes));
    } catch {
      return Response.json(
        { error: "corrupt_yjs_snapshot", message: "Failed to decode binary Yjs snapshot" },
        { status: 400 }
      );
    } finally {
      testDoc.destroy();
    }

    const { pool } = getDbClient();

    let wsRow: { id: string; org_id: string; role: string } | undefined;
    if (parsed.data.workspaceId) {
      const wsRes = await pool.query<{ id: string; org_id: string; role: string }>(
        `SELECT w.id, w.org_id, om.role
         FROM workspaces w
         JOIN org_memberships om ON om.org_id = w.org_id AND om.user_id = $2
         WHERE w.id = $1
         LIMIT 1`,
        [parsed.data.workspaceId, session.userId]
      );
      wsRow = wsRes.rows[0];
    } else {
      const wsRes = await pool.query<{ id: string; org_id: string; role: string }>(
        `SELECT w.id, w.org_id, om.role
         FROM workspaces w
         JOIN org_memberships om ON om.org_id = w.org_id AND om.user_id = $1
         ORDER BY w.created_at ASC
         LIMIT 1`,
        [session.userId]
      );
      wsRow = wsRes.rows[0];
    }

    if (!wsRow || !isValidRole(wsRow.role) || !hasPermission(wsRow.role, "board:write")) {
      return Response.json(
        { error: "workspace_forbidden", message: "No writable workspace available for import" },
        { status: 403 }
      );
    }

    const boardUuid = crypto.randomUUID();
    const roomId = boardUuid;
    const boardRes = await pool.query<{ id: string; room_id: string }>(
      `INSERT INTO boards (id, org_id, workspace_id, room_id, title, company_tab, visibility, default_mode, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'corporate', $8)
       RETURNING id, room_id`,
      [
        boardUuid,
        wsRow.org_id,
        wsRow.id,
        roomId,
        parsed.data.title,
        parsed.data.companyTab,
        parsed.data.visibility,
        session.userId,
      ]
    );
    const board = boardRes.rows[0]!;

    await pool.query(
      `INSERT INTO board_memberships (board_id, user_id, role)
       VALUES ($1, $2, 'owner')`,
      [board.id, session.userId]
    );

    await pool.query(
      `INSERT INTO board_snapshots (board_id, room_id, label, state_bytes, max_compacted_update_id, schema_version)
       VALUES ($1, $2, 'local-import', $3, 0, 2)`,
      [board.id, board.room_id, snapshotBytes]
    );

    return Response.json(
      {
        boardId: board.id,
        roomId: board.room_id,
        workspaceId: wsRow.id,
        orgId: wsRow.org_id,
      },
      { status: 201 }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
