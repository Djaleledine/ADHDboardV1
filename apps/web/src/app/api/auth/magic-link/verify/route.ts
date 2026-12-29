import { z } from "zod";
import { DEFAULT_SESSION_TTL_SEC } from "@/lib/auth/jwt";
import { consumeMagicLinkToken, sanitizeRelativeRedirect } from "@/lib/auth/magic-link";
import {
  appendSessionCookies,
  authErrorResponse,
  ensurePersonalWorkspaceForUser,
  isRequestSecure,
  issueSessionForUser,
} from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VerifyBodySchema = z.object({
  token: z.string().min(16).max(256),
});

async function handleVerify(req: Request, rawToken: string, redirectResponse: boolean): Promise<Response> {
  if (!rawToken || rawToken.length < 16) {
    return Response.json(
      { error: "invalid_token", message: "Magic-link token is missing or invalid" },
      { status: 400 }
    );
  }

  try {
    const { pool } = getDbClient();
    const consumed = await consumeMagicLinkToken(pool, rawToken);
    if (!consumed) {
      return Response.json(
        { error: "token_invalid_or_used", message: "Magic link is expired or has already been used" },
        { status: 401 }
      );
    }

    const displayName = consumed.email.split("@")[0] || "User";
    const provisioned = await ensurePersonalWorkspaceForUser({
      email: consumed.email,
      name: displayName,
      provider: "magic_link",
    });

    const session = await issueSessionForUser({
      userId: provisioned.userId,
      email: provisioned.email,
      name: provisioned.name,
      orgId: provisioned.orgId,
      role: "owner",
      req,
    });

    const destination = sanitizeRelativeRedirect(consumed.redirectTo, "/");

    const headers = new Headers();
    headers.set("Cache-Control", "no-store");
    appendSessionCookies(headers, session.token, DEFAULT_SESSION_TTL_SEC, isRequestSecure(req));

    if (redirectResponse) {
      headers.set("Location", destination);
      return new Response(null, {
        status: 302,
        headers,
      });
    }

    return Response.json(
      {
        user: {
          id: provisioned.userId,
          email: provisioned.email,
          name: provisioned.name,
          orgId: provisioned.orgId,
          workspaceId: provisioned.workspaceId,
        },
        expiresAt: session.expiresAt.toISOString(),
        redirectTo: destination,
      },
      {
        status: 200,
        headers,
      }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function GET(req: Request): Promise<Response> {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  return handleVerify(req, token, true);
}

export async function POST(req: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return Response.json({ error: "invalid_json", message: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = VerifyBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_input", message: "Magic-link token is required" },
      { status: 400 }
    );
  }
  return handleVerify(req, parsed.data.token, false);
}
