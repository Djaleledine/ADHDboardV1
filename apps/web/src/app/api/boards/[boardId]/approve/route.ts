import crypto from "node:crypto";
import { z } from "zod";
import { authErrorResponse, requireBoardPermission } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";
import { computeHmacSha256Hex } from "@/lib/security/crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CreateApprovalSchema = z.object({
  frameId: z.string().trim().min(1).max(128).optional(),
  status: z.enum(["approved", "rejected", "revoked"]).default("approved"),
  note: z.string().trim().max(2_000).default(""),
  snapshotSha256: z.string().trim().regex(/^[0-9a-f]{64}$/i).optional(),
  snapshotContent: z.string().max(200_000).optional(),
});

function getClientIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return req.headers.get("x-real-ip")?.trim() || null;
}

function resolveSigningSecret(): string | null {
  const secret =
    process.env.APPROVAL_SIGNING_SECRET?.trim() ||
    process.env.TICKET_SECRET?.trim() ||
    process.env.SYNC_SERVER_SECRET?.trim() ||
    "";
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") return null;
  return "dev-approval-signing-secret";
}

export async function GET(
  req: Request,
  context: { params: Promise<{ boardId: string }> }
): Promise<Response> {
  try {
    const { boardId } = await context.params;
    const { board } = await requireBoardPermission(req, boardId, "board:read");
    const { pool } = getDbClient();

    const res = await pool.query<{
      id: string;
      frame_id: string | null;
      approver_email: string;
      approver_name: string;
      status: string;
      note: string;
      snapshot_sha256: string;
      signature_hmac: string;
      approved_at: string | Date;
    }>(
      `SELECT id, frame_id, approver_email, approver_name, status, note, snapshot_sha256, signature_hmac, approved_at
       FROM board_approvals
       WHERE board_id = $1
       ORDER BY created_at DESC`,
      [board.id]
    );

    return Response.json(
      {
        approvals: res.rows.map((r) => ({
          id: r.id,
          frameId: r.frame_id,
          approverEmail: r.approver_email,
          approverName: r.approver_name,
          status: r.status,
          note: r.note,
          snapshotSha256: r.snapshot_sha256,
          signatureHmac: r.signature_hmac,
          approvedAt: new Date(r.approved_at).toISOString(),
        })),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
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
    const { session, board } = await requireBoardPermission(req, boardId, "board:comment");

    const signingSecret = resolveSigningSecret();
    if (!signingSecret) {
      return Response.json(
        { error: "signing_unconfigured", message: "APPROVAL_SIGNING_SECRET or TICKET_SECRET must be set in production" },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return Response.json(
        { error: "invalid_json", message: "Invalid JSON body" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const parsed = CreateApprovalSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_input", message: parsed.error.issues[0]?.message ?? "Invalid approval payload" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const data = parsed.data;
    const snapshotSha256 = data.snapshotSha256
      ? data.snapshotSha256.toLowerCase()
      : crypto
          .createHash("sha256")
          .update(data.snapshotContent ?? `${board.id}:${data.frameId ?? "*"}:${Date.now()}`, "utf8")
          .digest("hex");

    const approvedAtIso = new Date().toISOString();
    const signatureInput = [
      board.id,
      board.orgId,
      data.frameId ?? "*",
      session.email.toLowerCase(),
      data.status,
      snapshotSha256,
      approvedAtIso,
    ].join("|");
    const signatureHmac = computeHmacSha256Hex(signingSecret, signatureInput);

    const ipAddress = getClientIp(req);
    const userAgent = req.headers.get("user-agent");
    const { pool } = getDbClient();

    const insertRes = await pool.query<{ id: string }>(
      `INSERT INTO board_approvals (
         board_id, org_id, frame_id, approver_user_id, approver_email, approver_name,
         status, note, snapshot_sha256, signature_hmac, approved_at, ip_address, user_agent
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING id`,
      [
        board.id,
        board.orgId,
        data.frameId ?? null,
        session.userId,
        session.email,
        session.name,
        data.status,
        data.note,
        snapshotSha256,
        signatureHmac,
        approvedAtIso,
        ipAddress,
        userAgent,
      ]
    );
    const inserted = insertRes.rows[0];
    if (!inserted) {
      return Response.json(
        { error: "db_error", message: "Failed to record approval stamp" },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }

    await pool.query(
      `INSERT INTO audit_logs (org_id, actor_user_id, actor_email, action, target_type, target_id, outcome, severity, ip_address, user_agent, metadata)
       VALUES ($1, $2, $3, 'board.approval_stamped', 'board', $4, 'success', 4, $5, $6, $7::jsonb)`,
      [
        board.orgId,
        session.userId,
        session.email,
        board.id,
        ipAddress,
        userAgent,
        JSON.stringify({
          approvalId: inserted.id,
          frameId: data.frameId ?? null,
          status: data.status,
          snapshotSha256,
        }),
      ]
    );

    return Response.json(
      {
        approval: {
          id: inserted.id,
          boardId: board.id,
          frameId: data.frameId ?? null,
          approverEmail: session.email,
          approverName: session.name,
          status: data.status,
          note: data.note,
          snapshotSha256,
          signatureHmac,
          approvedAt: approvedAtIso,
        },
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
