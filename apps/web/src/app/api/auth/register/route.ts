import { z } from "zod";
import { DEFAULT_SESSION_TTL_SEC } from "@/lib/auth/jwt";
import { hashPassword, MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import {
  appendSessionCookies,
  authErrorResponse,
  ensurePersonalWorkspaceForUser,
  isRequestSecure,
  issueSessionForUser,
} from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";
import { renderWelcomeEmailTemplate, sendEuEmail } from "@/lib/email/eu-mailer";
import { checkRateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RegisterSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`)
    .max(256),
  name: z.string().trim().min(1).max(120),
  acceptTos: z.literal(true, {
    errorMap: () => ({ message: "You must accept the Terms of Service and Privacy Policy" }),
  }),
  locale: z.enum(["en", "fr", "de", "es", "nl"]).optional(),
  policyVersion: z.string().trim().max(32).optional(),
});

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(req: Request): Promise<Response> {
  const ip = getClientIp(req);
  const rl = await checkRateLimit(`auth:register:${ip}`, 10, 10 * 60_000);
  if (!rl.allowed) {
    return Response.json(
      { error: "rate_limited", message: "Too many registration attempts. Please try again later." },
      { status: 429, headers: { "Cache-Control": "no-store" } }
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

  const parsed = RegisterSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return Response.json(
      {
        error: "invalid_input",
        message: firstIssue?.message || "Invalid registration details",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const locale = parsed.data.locale ?? "en";
  const policyVersion = parsed.data.policyVersion ?? "1.0";
  const userAgent = req.headers.get("user-agent")?.slice(0, 512) ?? null;

  try {
    const { pool } = getDbClient();

    const existing = await pool.query<{ id: string }>(
      `SELECT id FROM users WHERE email = $1 LIMIT 1`,
      [email]
    );
    if (existing.rows[0]) {
      return Response.json(
        {
          error: "account_exists",
          message: "An account with this email already exists",
        },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }

    const passwordHash = await hashPassword(parsed.data.password);

    const workspace = await ensurePersonalWorkspaceForUser({
      email,
      name: parsed.data.name,
      provider: "password",
    });

    await pool.query(
      `UPDATE users SET locale = $2, updated_at = NOW() WHERE id = $1`,
      [workspace.userId, locale]
    );

    const credInsert = await pool.query<{ user_id: string }>(
      `INSERT INTO user_credentials (user_id, password_hash, algorithm, failed_attempts, locked_until, password_updated_at)
       VALUES ($1, $2, 'scrypt', 0, NULL, NOW())
       ON CONFLICT (user_id) DO NOTHING
       RETURNING user_id`,
      [workspace.userId, passwordHash]
    );
    if (!credInsert.rows[0]) {
      return Response.json(
        {
          error: "account_exists",
          message: "An account with this email already exists",
        },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }

    await pool.query(
      `INSERT INTO consent_records (user_id, org_id, purpose, granted, policy_version, ip_address, user_agent)
       VALUES
         ($1, $2, 'tos', true, $3, $4, $5),
         ($1, $2, 'privacy_policy', true, $3, $4, $5)`,
      [workspace.userId, workspace.orgId, policyVersion, ip === "unknown" ? null : ip, userAgent]
    );

    const session = await issueSessionForUser({
      userId: workspace.userId,
      email: workspace.email,
      name: workspace.name,
      orgId: workspace.orgId,
      role: "owner",
      req,
    });

    // Best-effort welcome email via Brevo EU (never blocks signup on transient relay errors)
    const origin = (
      process.env.NEXT_PUBLIC_APP_URL?.trim() || new URL(req.url).origin
    ).replace(/\/+$/, "");
    const welcome = renderWelcomeEmailTemplate({
      name: workspace.name,
      dashboardUrl: `${origin}/dashboard`,
      locale,
    });
    void sendEuEmail({
      to: workspace.email,
      toName: workspace.name,
      subject: welcome.subject,
      text: welcome.text,
      html: welcome.html,
      locale,
      tags: ["auth", "welcome"],
    }).catch(() => undefined);

    const headers = new Headers();
    headers.set("Cache-Control", "no-store");
    appendSessionCookies(headers, session.token, DEFAULT_SESSION_TTL_SEC, isRequestSecure(req));

    return Response.json(
      {
        ok: true,
        user: {
          id: workspace.userId,
          email: workspace.email,
          name: workspace.name,
          orgId: workspace.orgId,
          workspaceId: workspace.workspaceId,
          locale,
        },
        expiresAt: session.expiresAt.toISOString(),
      },
      {
        status: 201,
        headers,
      }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
