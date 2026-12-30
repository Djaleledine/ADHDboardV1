import { z } from "zod";
import { isValidRole, type OrgRole } from "@velocanvas/db";
import { DEFAULT_SESSION_TTL_SEC } from "@/lib/auth/jwt";
import { consumeDummyPasswordCheck, verifyPassword } from "@/lib/auth/password";
import {
  appendSessionCookies,
  authErrorResponse,
  isRequestSecure,
  issueSessionForUser,
} from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";
import { checkRateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LoginSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(1).max(256),
});

const GENERIC_AUTH_FAILURE = {
  error: "invalid_credentials",
  message: "Invalid email or password",
};

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(req: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return Response.json(
      { error: "invalid_json", message: "Invalid JSON body" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const parsed = LoginSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_input", message: "Email and password are required" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const ip = getClientIp(req);

  const rl = await checkRateLimit(`auth:login:${ip}:${email}`, 5, 60_000);
  if (!rl.allowed) {
    return Response.json(
      {
        error: "rate_limited",
        message: "Too many sign-in attempts. Please wait a minute and try again.",
      },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const { pool } = getDbClient();
    const userRes = await pool.query<{
      id: string;
      email: string;
      name: string;
      locale: string | null;
      disabled_at: string | Date | null;
      deleted_at: string | Date | null;
      password_hash: string | null;
      failed_attempts: number | null;
      locked_until: string | Date | null;
    }>(
      `SELECT u.id,
              u.email,
              u.name,
              u.locale,
              u.disabled_at,
              u.deleted_at,
              c.password_hash,
              c.failed_attempts,
              c.locked_until
       FROM users u
       LEFT JOIN user_credentials c ON c.user_id = u.id
       WHERE u.email = $1
       LIMIT 1`,
      [email]
    );

    const row = userRes.rows[0];
    if (!row || !row.password_hash || row.disabled_at || row.deleted_at) {
      await consumeDummyPasswordCheck(parsed.data.password);
      return Response.json(GENERIC_AUTH_FAILURE, {
        status: 401,
        headers: { "Cache-Control": "no-store" },
      });
    }

    if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
      await consumeDummyPasswordCheck(parsed.data.password);
      return Response.json(
        {
          error: "account_locked",
          message: "Account temporarily locked due to repeated failed attempts. Try again later.",
        },
        { status: 429, headers: { "Cache-Control": "no-store" } }
      );
    }

    const ok = await verifyPassword(row.password_hash, parsed.data.password);
    if (!ok) {
      const nextAttempts = (row.failed_attempts ?? 0) + 1;
      const shouldLock = nextAttempts >= 5;
      await pool.query(
        `UPDATE user_credentials
         SET failed_attempts = $2,
             locked_until = CASE WHEN $3 THEN NOW() + INTERVAL '5 minutes' ELSE NULL END,
             updated_at = NOW()
         WHERE user_id = $1`,
        [row.id, nextAttempts, shouldLock]
      );
      return Response.json(GENERIC_AUTH_FAILURE, {
        status: 401,
        headers: { "Cache-Control": "no-store" },
      });
    }

    await pool.query(
      `UPDATE user_credentials
       SET failed_attempts = 0, locked_until = NULL, updated_at = NOW()
       WHERE user_id = $1`,
      [row.id]
    );

    const memRes = await pool.query<{ org_id: string; role: string }>(
      `SELECT org_id, role FROM org_memberships WHERE user_id = $1 ORDER BY created_at ASC LIMIT 1`,
      [row.id]
    );
    const orgId = memRes.rows[0]?.org_id ?? null;
    const rawRole = memRes.rows[0]?.role;
    const role: OrgRole = rawRole && isValidRole(rawRole) ? rawRole : "viewer";

    const session = await issueSessionForUser({
      userId: row.id,
      email: row.email,
      name: row.name,
      orgId,
      role,
      req,
    });

    const headers = new Headers();
    headers.set("Cache-Control", "no-store");
    appendSessionCookies(headers, session.token, DEFAULT_SESSION_TTL_SEC, isRequestSecure(req));

    return Response.json(
      {
        ok: true,
        user: {
          id: row.id,
          email: row.email,
          name: row.name,
          orgId,
          role,
          locale: row.locale ?? "en",
        },
        expiresAt: session.expiresAt.toISOString(),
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
