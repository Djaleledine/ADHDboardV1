import crypto from "node:crypto";
import { z } from "zod";
import { isRoleAtLeast } from "@velocanvas/db";
import { authErrorResponse, requireBoardPermission } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LiveKitTokenSchema = z.object({
  boardId: z.string().trim().min(1).max(128),
});

function signLiveKitAccessToken(params: {
  apiKey: string;
  apiSecret: string;
  identity: string;
  name: string;
  roomName: string;
  canPublish: boolean;
  ttlSec?: number;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSec = params.ttlSec ?? 60 * 60 * 2; // 2 hours
  const headerB64 = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" }), "utf8").toString(
    "base64url"
  );
  const payloadB64 = Buffer.from(
    JSON.stringify({
      iss: params.apiKey,
      sub: params.identity,
      name: params.name,
      nbf: nowSec - 10,
      exp: nowSec + ttlSec,
      jti: crypto.randomUUID(),
      video: {
        room: params.roomName,
        roomJoin: true,
        canPublish: params.canPublish,
        canPublishData: params.canPublish,
        canSubscribe: true,
      },
    }),
    "utf8"
  ).toString("base64url");
  const signingInput = `${headerB64}.${payloadB64}`;
  const sigB64 = crypto
    .createHmac("sha256", params.apiSecret)
    .update(signingInput, "utf8")
    .digest("base64url");
  return `${signingInput}.${sigB64}`;
}

export async function POST(req: Request): Promise<Response> {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return Response.json({ error: "invalid_json", message: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = LiveKitTokenSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_input", message: "Valid boardId is required" },
        { status: 400 }
      );
    }

    const { session, role, board } = await requireBoardPermission(
      req,
      parsed.data.boardId,
      "board:read"
    );

    const apiKey = process.env.LIVEKIT_API_KEY?.trim() ?? "";
    const apiSecret = process.env.LIVEKIT_API_SECRET?.trim() ?? "";
    const serverUrl = (
      process.env.LIVEKIT_URL?.trim() ||
      process.env.NEXT_PUBLIC_LIVEKIT_URL?.trim() ||
      ""
    ).replace(/\/+$/, "");

    if (!apiKey || !apiSecret || !serverUrl) {
      return Response.json(
        { error: "livekit_not_configured", message: "LiveKit SFU credentials are not configured" },
        { status: 503 }
      );
    }

    const roomName = `vc-board-${board.roomId}`;
    const canPublish = isRoleAtLeast(role, "commenter");

    const token = signLiveKitAccessToken({
      apiKey,
      apiSecret,
      identity: session.userId,
      name: session.name,
      roomName,
      canPublish,
    });

    return Response.json(
      {
        token,
        serverUrl,
        roomName,
        canPublish,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
