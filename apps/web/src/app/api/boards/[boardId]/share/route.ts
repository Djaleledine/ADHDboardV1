import crypto from "node:crypto";
import { z } from "zod";
import { signShareToken } from "@/lib/auth/jwt";
import { authErrorResponse, requireBoardPermission } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CreateShareSchema = z.object({
  label: z.string().trim().min(1).max(120).default("Read-only link"),
  expiresInHours: z.number().finite().min(1).max(24 * 365).default(24 * 7),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ boardId: string }> }
): Promise<Response> {
  try {
    const { boardId } = await context.params;
    const { board } = await requireBoardPermission(req, boardId, "board:share");
    const { pool } = getDbClient();

    const res = await pool.query<{
      id: string;
      label: string;
      role: string;
      expires_at: string;
      revoked_at: string | null;
      created_at: string;
    }>(
      `SELECT id, label, role, expires_at, revoked_at, created_at
       FROM board_share_tokens
       WHERE board_id = $1
       ORDER BY created_at DESC`,
      [board.id]
    );

    return Response.json({
      shares: res.rows.map((r) => ({
        id: r.id,
        label: r.label,
        role: "viewer" as const,
        expiresAt: r.expires_at,
        revokedAt: r.revoked_at,
        active: !r.revoked_at && new Date(r.expires_at).getTime() > Date.now(),
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ boardId: string }> }
): Promise<Response> {
  try {
    const { boardId } = await context.params;
    const { session, board } = await requireBoardPermission(req, boardId, "board:share");

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      rawBody = {};
    }

    const parsed = CreateShareSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_input", message: "Invalid share link parameters" },
        { status: 400 }
      );
    }

    const shareId = crypto.randomUUID();
    const ttlSec = Math.round(parsed.data.expiresInHours * 3600);
    const expiresAt = new Date(Date.now() + ttlSec * 1000);

    // Strictly enforce viewer-only role inside signed Ed25519 share JWT.
    const token = await signShareToken({
      shareId,
      boardId: board.id,
      exp: Math.floor(expiresAt.getTime() / 1000),
    });
    const tokenHash = crypto.createHash("sha256").update(token, "utf8").digest("hex");

    const { pool } = getDbClient();
    await pool.query(
      `INSERT INTO board_share_tokens (id, board_id, label, token_hash, role, created_by, expires_at)
       VALUES ($1, $2, $3, $4, 'viewer', $5, $6)`,
      [shareId, board.id, parsed.data.label, tokenHash, session.userId, expiresAt.toISOString()]
    );

    const origin = (
      process.env.NEXT_PUBLIC_APP_URL?.trim() || new URL(req.url).origin
    ).replace(/\/+$/, "");
    const shareUrl = `${origin}/room/${encodeURIComponent(board.id)}?share=${encodeURIComponent(token)}`;

    return Response.json(
      {
        id: shareId,
        label: parsed.data.label,
        token,
        shareUrl,
        role: "viewer" as const,
        expiresAt: expiresAt.toISOString(),
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
