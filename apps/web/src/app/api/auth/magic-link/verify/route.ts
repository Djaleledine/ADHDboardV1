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
  acceptTos: z.boolean().optional(),
});

async function handleVerify(
  req: Request,
  rawToken: string,
  redirectResponse: boolean,
  tosAccepted = false
): Promise<Response> {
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

    if (tosAccepted) {
      const existingConsent = await pool.query(
        `SELECT 1 FROM consent_records WHERE user_id = $1 AND purpose = 'tos' AND granted = true LIMIT 1`,
        [provisioned.userId]
      );
      if ((existingConsent.rowCount ?? 0) === 0) {
        const ip =
          req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
          req.headers.get("x-real-ip")?.trim() ||
          null;
        const userAgent = req.headers.get("user-agent") || null;
        await pool.query(
          `INSERT INTO consent_records (user_id, org_id, purpose, granted, policy_version, ip_address, user_agent, metadata)
           VALUES
             ($1, $2, 'tos', true, '1.0', $3, $4, '{"source":"magic_link"}'::jsonb),
             ($1, $2, 'privacy_policy', true, '1.0', $3, $4, '{"source":"magic_link"}'::jsonb)`,
          [provisioned.userId, provisioned.orgId, ip, userAgent]
        );
      }
    }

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
  const url = new URL(req.url);
  const token = url.searchParams.get("token") ?? "";
  const tosAccepted = url.searchParams.get("tos") === "1";
  return handleVerify(req, token, true, tosAccepted);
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
  return handleVerify(req, parsed.data.token, false, parsed.data.acceptTos === true);
}
