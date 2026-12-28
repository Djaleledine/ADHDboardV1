import crypto from "node:crypto";
import { z } from "zod";
import { hasPermission, isValidRole } from "@velocanvas/db";
import { authErrorResponse, requireSession } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CreateBoardSchema = z.object({
  workspaceId: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(200),
  companyTab: z
    .enum(["sales", "engineering", "product_ops", "agencies", "regulated_enterprise"])
    .optional(),
  visibility: z.enum(["private", "workspace", "org"]).optional(),
  defaultMode: z.enum(["corporate", "focus", "meeting"]).optional(),
  roomId: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{3,128}$/)
    .optional(),
});

export async function GET(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    const { pool } = getDbClient();
    const reqUrl = new URL(req.url);
    const workspaceId = reqUrl.searchParams.get("workspaceId")?.trim() || null;

    const params: unknown[] = [session.userId];
    let filterSql = "";
    if (workspaceId) {
      params.push(workspaceId);
      filterSql = `AND b.workspace_id = $2`;
    }

    const res = await pool.query<{
      id: string;
      org_id: string;
      workspace_id: string;
      room_id: string;
      title: string;
      company_tab: string;
      visibility: string;
      default_mode: string;
      created_at: string;
      updated_at: string;
      org_role: string | null;
      board_role: string | null;
    }>(
      `SELECT b.id,
              b.org_id,
              b.workspace_id,
              b.room_id,
              b.title,
              b.company_tab,
              b.visibility,
              b.default_mode,
              b.created_at,
              b.updated_at,
              om.role AS org_role,
              bm.role AS board_role
       FROM boards b
       LEFT JOIN org_memberships om ON om.org_id = b.org_id AND om.user_id = $1
       LEFT JOIN board_memberships bm ON bm.board_id = b.id AND bm.user_id = $1
       WHERE b.archived_at IS NULL
         AND (
           bm.user_id IS NOT NULL
           OR (om.user_id IS NOT NULL AND (b.visibility <> 'private' OR om.role IN ('owner', 'admin')))
         )
         ${filterSql}
       ORDER BY b.updated_at DESC`,
      params
    );

    return Response.json({
      boards: res.rows.map((r) => ({
        id: r.id,
        orgId: r.org_id,
        workspaceId: r.workspace_id,
        roomId: r.room_id,
        title: r.title,
        companyTab: r.company_tab,
        visibility: r.visibility,
        defaultMode: r.default_mode,
        role: r.board_role ?? r.org_role ?? "viewer",
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function POST(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return Response.json({ error: "invalid_json", message: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = CreateBoardSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_input", message: "Valid board title is required" },
        { status: 400 }
      );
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

    if (!wsRow || !isValidRole(wsRow.role)) {
      return Response.json(
        { error: "workspace_not_found", message: "Accessible workspace not found" },
        { status: 404 }
      );
    }

    if (!hasPermission(wsRow.role, "board:write")) {
      return Response.json(
        { error: "forbidden", message: "Insufficient permission to create boards" },
        { status: 403 }
      );
    }

    const boardUuid = crypto.randomUUID();
    const roomId = parsed.data.roomId ?? boardUuid;
    const boardRes = await pool.query<{
      id: string;
      org_id: string;
      workspace_id: string;
      room_id: string;
      title: string;
      company_tab: string;
      visibility: string;
      default_mode: string;
      created_at: string;
      updated_at: string;
    }>(
      `INSERT INTO boards (id, org_id, workspace_id, room_id, title, company_tab, visibility, default_mode, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, org_id, workspace_id, room_id, title, company_tab, visibility, default_mode, created_at, updated_at`,
      [
        boardUuid,
        wsRow.org_id,
        wsRow.id,
        roomId,
        parsed.data.title,
        parsed.data.companyTab ?? "engineering",
        parsed.data.visibility ?? "workspace",
        parsed.data.defaultMode ?? "corporate",
        session.userId,
      ]
    );
    const board = boardRes.rows[0]!;

    await pool.query(
      `INSERT INTO board_memberships (board_id, user_id, role)
       VALUES ($1, $2, 'owner')
       ON CONFLICT (board_id, user_id) DO NOTHING`,
      [board.id, session.userId]
    );

    return Response.json(
      {
        board: {
          id: board.id,
          orgId: board.org_id,
          workspaceId: board.workspace_id,
          roomId: board.room_id,
          title: board.title,
          companyTab: board.company_tab,
          visibility: board.visibility,
          defaultMode: board.default_mode,
          role: "owner",
          createdAt: board.created_at,
          updatedAt: board.updated_at,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
