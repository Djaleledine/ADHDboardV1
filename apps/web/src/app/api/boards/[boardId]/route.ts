import { z } from "zod";
import { authErrorResponse, requireBoardPermission } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UpdateBoardSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  companyTab: z
    .enum(["sales", "engineering", "product_ops", "agencies", "regulated_enterprise"])
    .optional(),
  visibility: z.enum(["private", "workspace", "org"]).optional(),
  defaultMode: z.enum(["corporate", "focus", "meeting"]).optional(),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ boardId: string }> }
): Promise<Response> {
  try {
    const { boardId } = await context.params;
    const { board, role } = await requireBoardPermission(req, boardId, "board:read");
    return Response.json({
      board: {
        ...board,
        role,
      },
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ boardId: string }> }
): Promise<Response> {
  try {
    const { boardId } = await context.params;
    const { board, role } = await requireBoardPermission(req, boardId, "board:write");

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return Response.json({ error: "invalid_json", message: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = UpdateBoardSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_input", message: "Invalid board update fields" },
        { status: 400 }
      );
    }

    const setClauses: string[] = [];
    const values: unknown[] = [];

    if (parsed.data.title !== undefined) {
      values.push(parsed.data.title);
      setClauses.push(`title = $${values.length}`);
    }
    if (parsed.data.companyTab !== undefined) {
      values.push(parsed.data.companyTab);
      setClauses.push(`company_tab = $${values.length}`);
    }
    if (parsed.data.visibility !== undefined) {
      values.push(parsed.data.visibility);
      setClauses.push(`visibility = $${values.length}`);
    }
    if (parsed.data.defaultMode !== undefined) {
      values.push(parsed.data.defaultMode);
      setClauses.push(`default_mode = $${values.length}`);
    }

    if (setClauses.length === 0) {
      return Response.json({ board: { ...board, role } });
    }

    values.push(board.id);
    setClauses.push(`updated_at = NOW()`);

    const { pool } = getDbClient();
    const res = await pool.query<{
      id: string;
      org_id: string;
      workspace_id: string;
      room_id: string;
      title: string;
      company_tab: string;
      visibility: string;
      default_mode: string;
      updated_at: string;
    }>(
      `UPDATE boards
       SET ${setClauses.join(", ")}
       WHERE id = $${values.length}
       RETURNING id, org_id, workspace_id, room_id, title, company_tab, visibility, default_mode, updated_at`,
      values
    );
    const updated = res.rows[0]!;

    return Response.json({
      board: {
        id: updated.id,
        orgId: updated.org_id,
        workspaceId: updated.workspace_id,
        roomId: updated.room_id,
        title: updated.title,
        companyTab: updated.company_tab,
        visibility: updated.visibility,
        defaultMode: updated.default_mode,
        role,
        updatedAt: updated.updated_at,
      },
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ boardId: string }> }
): Promise<Response> {
  try {
    const { boardId } = await context.params;
    const { board } = await requireBoardPermission(req, boardId, "board:delete");
    const { pool } = getDbClient();

    await pool.query(
      `UPDATE boards SET archived_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [board.id]
    );

    return Response.json({ ok: true, id: board.id });
  } catch (err) {
    return authErrorResponse(err);
  }
}
