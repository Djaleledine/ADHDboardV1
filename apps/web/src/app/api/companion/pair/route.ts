import crypto from "node:crypto";
import { z } from "zod";
import { authErrorResponse, requireBoardPermission } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAIRING_TTL_MS = 120_000;

const pairBodySchema = z.object({
  boardId: z.string().trim().min(1).max(160),
  deviceLabel: z.string().trim().max(80).optional(),
  pcClientId: z.string().trim().max(80).optional(),
});

function resolveAppOrigin(req: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall through to request URL origin
    }
  }
  try {
    return new URL(req.url).origin;
  } catch {
    return "https://adhdboardv1.vercel.app";
  }
}

/**
 * Generates a single-use, 120-second QR companion pairing token for PC -> Mobile PWA pairing.
 * Stores only the SHA-256 hash (`token_hash`) in `companion_pairings`.
 */
export async function POST(req: Request): Promise<Response> {
  try {
    const raw = await req.json().catch(() => null);
    const parsed = pairBodySchema.safeParse(raw);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_request", message: "A valid boardId is required." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const { session, board } = await requireBoardPermission(req, parsed.data.boardId, "board:read");

    const pairingCode = crypto.randomBytes(32).toString("base64url");
    const tokenHash = crypto.createHash("sha256").update(pairingCode, "utf8").digest("hex");
    const shortCode = crypto.randomBytes(4).toString("hex").toUpperCase();
    const deviceLabel = (parsed.data.deviceLabel ?? parsed.data.pcClientId ?? "").trim() || null;
    const expiresAt = new Date(Date.now() + PAIRING_TTL_MS);

    const { pool } = getDbClient();
    await pool.query(
      `INSERT INTO companion_pairings (board_id, room_id, user_id, token_hash, pair_code, device_label, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        board.id,
        board.roomId,
        session.userId,
        tokenHash,
        shortCode,
        deviceLabel,
        expiresAt.toISOString(),
      ],
    );

    const origin = resolveAppOrigin(req);
    const qrUrl = `${origin}/m/pair?code=${encodeURIComponent(pairingCode)}`;

    return Response.json(
      {
        pairingCode,
        pairCode: shortCode,
        qrUrl,
        boardId: board.id,
        roomId: board.roomId,
        boardTitle: board.title,
        expiresAt: expiresAt.toISOString(),
        ttlSeconds: Math.floor(PAIRING_TTL_MS / 1000),
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
