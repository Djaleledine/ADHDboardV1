import { z } from "zod";
import {
  mintMagicLinkRecord,
  sanitizeRelativeRedirect,
  sendMagicLinkEmail,
} from "@/lib/auth/magic-link";
import { authErrorResponse } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MagicLinkRequestSchema = z.object({
  email: z.string().trim().email().max(320),
  redirectTo: z.string().max(512).optional(),
  acceptTos: z.boolean().optional(),
});

export async function POST(req: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return Response.json({ error: "invalid_json", message: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = MagicLinkRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_input", message: "A valid email address is required" },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const redirectTo = sanitizeRelativeRedirect(parsed.data.redirectTo, "/");

  try {
    const { pool } = getDbClient();
    const bundle = await mintMagicLinkRecord(pool, email, redirectTo);
    const origin = (
      process.env.NEXT_PUBLIC_APP_URL?.trim() || new URL(req.url).origin
    ).replace(/\/+$/, "");
    const tosParam = parsed.data.acceptTos === true ? "&tos=1" : "";
    const verifyUrl = `${origin}/api/auth/magic-link/verify?token=${encodeURIComponent(bundle.rawToken)}${tosParam}`;

    await sendMagicLinkEmail({
      to: email,
      verifyUrl,
      expiresMinutes: 15,
    });

    // Always return generic 202 response so user existence cannot be enumerated.
    return Response.json(
      {
        ok: true,
        message: "If that email is eligible, a single-use sign-in link has been sent.",
        expiresAt: bundle.expiresAt.toISOString(),
      },
      { status: 202, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
