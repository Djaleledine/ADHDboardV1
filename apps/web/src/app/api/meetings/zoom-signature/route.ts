import crypto from "node:crypto";
import { z } from "zod";
import { isRoleAtLeast } from "@velocanvas/db";
import { authErrorResponse, requireBoardPermission } from "@/lib/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ZoomSignatureSchema = z.object({
  boardId: z.string().trim().min(1).max(128),
  meetingNumber: z.string().trim().regex(/^\d{6,16}$/, "meetingNumber must be 6-16 digits"),
  role: z.union([z.literal(0), z.literal(1)]).default(0),
});

function signZoomSdkJwt(
  sdkKey: string,
  sdkSecret: string,
  meetingNumber: string,
  role: 0 | 1,
  nowSec = Math.floor(Date.now() / 1000)
): string {
  const iat = nowSec - 30;
  const exp = nowSec + 60 * 60 * 2; // 2 hours
  const headerB64 = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" }), "utf8").toString(
    "base64url"
  );
  const payloadB64 = Buffer.from(
    JSON.stringify({
      sdkKey,
      mn: meetingNumber,
      role,
      iat,
      exp,
      appKey: sdkKey,
      tokenExp: exp,
    }),
    "utf8"
  ).toString("base64url");
  const signingInput = `${headerB64}.${payloadB64}`;
  const sigB64 = crypto
    .createHmac("sha256", sdkSecret)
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

    const parsed = ZoomSignatureSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        {
          error: "invalid_input",
          message: parsed.error.issues[0]?.message ?? "Invalid Zoom signature request",
        },
        { status: 400 }
      );
    }

    const { role: boardRole } = await requireBoardPermission(
      req,
      parsed.data.boardId,
      "board:read"
    );

    // Strictly restrict Zoom host role (1) to editor/admin/owner.
    if (parsed.data.role === 1 && !isRoleAtLeast(boardRole, "editor")) {
      return Response.json(
        { error: "forbidden", message: "Host role requires editor permission or higher" },
        { status: 403 }
      );
    }

    const sdkKey = process.env.ZOOM_SDK_KEY?.trim() ?? "";
    const sdkSecret = process.env.ZOOM_SDK_SECRET?.trim() ?? "";
    if (!sdkKey || !sdkSecret) {
      return Response.json(
        { error: "zoom_not_configured", message: "Zoom Meeting SDK credentials are not configured" },
        { status: 503 }
      );
    }

    const signature = signZoomSdkJwt(
      sdkKey,
      sdkSecret,
      parsed.data.meetingNumber,
      parsed.data.role
    );

    return Response.json(
      {
        signature,
        sdkKey,
        role: parsed.data.role,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
