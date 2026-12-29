import crypto from "node:crypto";
import {
  effectiveBoardRole,
  hasPermission,
  isValidRole,
  type AuthProvider,
  type OrgRole,
  type PermissionAction,
} from "@velocanvas/db";
import type { AuthSession } from "@velocanvas/sync";
import { getDbClient, getDbClientOrNull, slugify } from "../db.js";
import { DEFAULT_SESSION_TTL_SEC, signSessionToken, verifySessionToken } from "./jwt.js";
import type { PgQueryRunner } from "./magic-link.js";

export const SESSION_COOKIE_NAME = "vc_session";
export const LOGGED_IN_COOKIE_NAME = "vc_logged_in";
export const OIDC_COOKIE_NAME = "vc_oidc_tx";

export class AuthHttpError extends Error {
  public readonly status: 401 | 403 | 404 | 503;
  public readonly code: string;

  constructor(status: 401 | 403 | 404 | 503, code: string, message: string) {
    super(message);
    this.name = "AuthHttpError";
    this.status = status;
    this.code = code;
  }
}

export interface BoardAccessRecord {
  id: string;
  orgId: string;
  workspaceId: string;
  roomId: string;
  title: string;
  companyTab: string;
  visibility: string;
}

export interface SessionDeps {
  pool?: PgQueryRunner | null;
  publicKeyPem?: string;
}

export function parseCookieHeader(header: string | null): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

export function isRequestSecure(req: Request): boolean {
  const proto = req.headers.get("x-forwarded-proto");
  if (proto) {
    return proto.split(",")[0]!.trim().toLowerCase() === "https";
  }
  try {
    return new URL(req.url).protocol === "https:";
  } catch {
    return process.env.NODE_ENV === "production";
  }
}

export function buildLoggedInHintCookie(
  maxAgeSec = DEFAULT_SESSION_TTL_SEC,
  secure = process.env.NODE_ENV === "production"
): string {
  const parts = [
    `${LOGGED_IN_COOKIE_NAME}=1`,
    "Path=/",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, Math.floor(maxAgeSec))}`,
  ];
  if (secure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function buildClearLoggedInHintCookie(
  secure = process.env.NODE_ENV === "production"
): string {
  const parts = [
    `${LOGGED_IN_COOKIE_NAME}=`,
    "Path=/",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (secure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function buildSessionCookie(
  token: string,
  maxAgeSec = DEFAULT_SESSION_TTL_SEC,
  secure = process.env.NODE_ENV === "production"
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, Math.floor(maxAgeSec))}`,
  ];
  if (secure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function buildClearSessionCookie(
  secure = process.env.NODE_ENV === "production"
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (secure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function appendSessionCookies(
  headers: Headers,
  token: string,
  maxAgeSec = DEFAULT_SESSION_TTL_SEC,
  secure = process.env.NODE_ENV === "production"
): void {
  headers.append("Set-Cookie", buildSessionCookie(token, maxAgeSec, secure));
  headers.append("Set-Cookie", buildLoggedInHintCookie(maxAgeSec, secure));
}

export function appendClearSessionCookies(
  headers: Headers,
  secure = process.env.NODE_ENV === "production"
): void {
  headers.append("Set-Cookie", buildClearSessionCookie(secure));
  headers.append("Set-Cookie", buildClearLoggedInHintCookie(secure));
}

export function extractSessionToken(req: Request): string | null {
  const cookies = parseCookieHeader(req.headers.get("cookie"));
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken && cookieToken.trim()) {
    return cookieToken.trim();
  }

  const authHeader = req.headers.get("authorization");
  if (authHeader) {
    const match = authHeader.match(/^Bearer\s+(\S+)$/i);
    if (match?.[1]) {
      return match[1];
    }
  }

  return null;
}

/**
 * Verifies the caller's session from HTTP-only `vc_session` cookie (preferred)
 * or `Authorization: Bearer <jwt>` fallback. When Postgres is configured, also
 * confirms the session is not revoked and the user is not disabled (e.g. via SCIM).
 */
export async function requireSession(
  req: Request,
  deps: SessionDeps = {}
): Promise<AuthSession> {
  const token = extractSessionToken(req);
  if (!token) {
    throw new AuthHttpError(401, "unauthenticated", "Authentication required");
  }

  let claims;
  try {
    claims = await verifySessionToken(token, { publicKeyPem: deps.publicKeyPem });
  } catch {
    throw new AuthHttpError(401, "invalid_session", "Invalid or expired session token");
  }

  const pool = deps.pool !== undefined ? deps.pool : getDbClientOrNull()?.pool ?? null;
  let resolvedEmail = claims.email;
  let resolvedName = claims.name;
  let resolvedOrgId = claims.orgId;

  if (pool) {
    const res = await pool.query<{
      user_id: string;
      email: string;
      name: string;
      org_id: string | null;
      disabled_at: string | Date | null;
      revoked_at: string | Date | null;
      expires_at: string | Date;
    }>(
      `SELECT u.id AS user_id, u.email, u.name, s.org_id, u.disabled_at, s.revoked_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.jti = $1 AND s.user_id = $2
       LIMIT 1`,
      [claims.jti, claims.sub]
    );

    const row = res.rows[0];
    if (!row) {
      throw new AuthHttpError(401, "session_not_found", "Session does not exist");
    }
    if (row.revoked_at) {
      throw new AuthHttpError(401, "session_revoked", "Session has been revoked");
    }
    if (row.disabled_at) {
      throw new AuthHttpError(403, "user_disabled", "User account has been disabled");
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      throw new AuthHttpError(401, "session_expired", "Session has expired");
    }

    resolvedEmail = row.email;
    resolvedName = row.name;
    resolvedOrgId = row.org_id ?? claims.orgId;
  }

  return {
    userId: claims.sub,
    email: resolvedEmail,
    name: resolvedName,
    orgId: resolvedOrgId,
    role: claims.role ?? "viewer",
    token,
    expiresAt: claims.exp * 1000,
    mode: "saas",
  };
}

/**
 * Resolves the caller's effective organization role and checks `hasPermission`.
 */
export async function requireOrgPermission(
  req: Request,
  orgId: string,
  action: PermissionAction,
  deps: SessionDeps = {}
): Promise<{ session: AuthSession; role: OrgRole }> {
  const session = await requireSession(req, deps);
  const pool = deps.pool !== undefined ? deps.pool : getDbClient().pool;
  if (!pool) {
    throw new AuthHttpError(503, "db_unavailable", "Database pool is unavailable");
  }

  const res = await pool.query<{ role: string }>(
    `SELECT role FROM org_memberships WHERE org_id = $1 AND user_id = $2 LIMIT 1`,
    [orgId, session.userId]
  );

  const rawRole = res.rows[0]?.role;
  if (!rawRole || !isValidRole(rawRole)) {
    throw new AuthHttpError(403, "org_access_denied", "Organization access denied");
  }

  if (!hasPermission(rawRole, action)) {
    throw new AuthHttpError(403, "forbidden", `Missing permission: ${action}`);
  }

  return {
    session: { ...session, orgId, role: rawRole },
    role: rawRole,
  };
}

/**
 * Enforces the `@velocanvas/db` RBAC matrix for a specific board (`boardId` UUID or `roomId`).
 */
export async function requireBoardPermission(
  req: Request,
  boardId: string,
  action: PermissionAction,
  deps: SessionDeps = {}
): Promise<{ session: AuthSession; role: OrgRole; board: BoardAccessRecord }> {
  const session = await requireSession(req, deps);
  const pool = deps.pool !== undefined ? deps.pool : getDbClient().pool;
  if (!pool) {
    throw new AuthHttpError(503, "db_unavailable", "Database pool is unavailable");
  }

  const res = await pool.query<{
    id: string;
    org_id: string;
    workspace_id: string;
    room_id: string;
    title: string;
    company_tab: string;
    visibility: string;
    org_role: string | null;
    board_role: string | null;
  }>(
    `SELECT b.id,
            b.org_id,
            b.workspace_id,
            b.room_id,
            b.title,
            b.company_tab,
            b.visibility,
            om.role AS org_role,
            bm.role AS board_role
     FROM boards b
     LEFT JOIN org_memberships om ON om.org_id = b.org_id AND om.user_id = $2
     LEFT JOIN board_memberships bm ON bm.board_id = b.id AND bm.user_id = $2
     WHERE (b.id::text = $1 OR b.room_id = $1)
       AND b.archived_at IS NULL
     LIMIT 1`,
    [boardId, session.userId]
  );

  const row = res.rows[0];
  if (!row) {
    throw new AuthHttpError(404, "board_not_found", "Board not found");
  }

  const orgRole = row.org_role && isValidRole(row.org_role) ? row.org_role : null;
  const boardRole = row.board_role && isValidRole(row.board_role) ? row.board_role : null;

  // Private boards require explicit board membership (or org admin/owner)
  let effectiveRole: OrgRole | null;
  if (row.visibility === "private" && !boardRole && orgRole !== "owner" && orgRole !== "admin") {
    effectiveRole = null;
  } else {
    effectiveRole = effectiveBoardRole(orgRole, boardRole);
  }

  if (!effectiveRole || !hasPermission(effectiveRole, action)) {
    throw new AuthHttpError(403, "forbidden", `Missing permission: ${action}`);
  }

  return {
    session: { ...session, orgId: row.org_id, role: effectiveRole },
    role: effectiveRole,
    board: {
      id: row.id,
      orgId: row.org_id,
      workspaceId: row.workspace_id,
      roomId: row.room_id,
      title: row.title,
      companyTab: row.company_tab,
      visibility: row.visibility,
    },
  };
}

/**
 * Ensures a user row, personal organization, and default workspace exist on first sign-in.
 */
export async function ensurePersonalWorkspaceForUser(params: {
  email: string;
  name: string;
  avatarUrl?: string | null;
  provider: AuthProvider;
  externalId?: string | null;
}): Promise<{
  userId: string;
  email: string;
  name: string;
  orgId: string;
  workspaceId: string;
}> {
  const { pool } = getDbClient();
  const email = params.email.trim().toLowerCase();
  const name = params.name.trim() || email.split("@")[0] || "User";

  const userRes = await pool.query<{
    id: string;
    email: string;
    name: string;
    disabled_at: string | Date | null;
  }>(
    `INSERT INTO users (email, name, avatar_url, auth_provider, external_id)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (email) DO UPDATE SET
       name = COALESCE(NULLIF(EXCLUDED.name, ''), users.name),
       avatar_url = COALESCE(EXCLUDED.avatar_url, users.avatar_url),
       updated_at = NOW()
     RETURNING id, email, name, disabled_at`,
    [email, name, params.avatarUrl ?? null, params.provider, params.externalId ?? null]
  );

  const user = userRes.rows[0];
  if (!user) {
    throw new Error("Failed to upsert user record");
  }
  if (user.disabled_at) {
    throw new AuthHttpError(403, "user_disabled", "User account has been disabled");
  }

  const membershipRes = await pool.query<{ org_id: string }>(
    `SELECT org_id FROM org_memberships WHERE user_id = $1 ORDER BY created_at ASC LIMIT 1`,
    [user.id]
  );

  let orgId = membershipRes.rows[0]?.org_id;
  if (!orgId) {
    const baseSlug = slugify(name, "personal");
    const uniqueSlug = `${baseSlug}-${crypto.randomBytes(3).toString("hex")}`;
    const orgRes = await pool.query<{ id: string }>(
      `INSERT INTO organizations (name, slug, plan)
       VALUES ($1, $2, 'free')
       RETURNING id`,
      [`${name}'s Workspace`, uniqueSlug]
    );
    orgId = orgRes.rows[0]!.id;

    await pool.query(
      `INSERT INTO org_memberships (org_id, user_id, role)
       VALUES ($1, $2, 'owner')
       ON CONFLICT (org_id, user_id) DO NOTHING`,
      [orgId, user.id]
    );
  }

  const wsRes = await pool.query<{ id: string }>(
    `SELECT id FROM workspaces WHERE org_id = $1 ORDER BY created_at ASC LIMIT 1`,
    [orgId]
  );

  let workspaceId = wsRes.rows[0]?.id;
  if (!workspaceId) {
    const createdWs = await pool.query<{ id: string }>(
      `INSERT INTO workspaces (org_id, name, slug, default_company_tab, created_by)
       VALUES ($1, 'General', 'general', 'engineering', $2)
       RETURNING id`,
      [orgId, user.id]
    );
    workspaceId = createdWs.rows[0]!.id;
  }

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    orgId,
    workspaceId,
  };
}

/**
 * Persists a session row in Postgres and returns a signed Ed25519 JWT + Set-Cookie header.
 */
export async function issueSessionForUser(params: {
  userId: string;
  email: string;
  name: string;
  orgId: string | null;
  role?: OrgRole;
  req: Request;
  ttlSec?: number;
}): Promise<{
  token: string;
  jti: string;
  expiresAt: Date;
  cookie: string;
  hintCookie: string;
  cookies: string[];
}> {
  const ttlSec = Math.max(60, Math.floor(params.ttlSec ?? DEFAULT_SESSION_TTL_SEC));
  const jti = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + ttlSec * 1000);

  const dbClient = getDbClientOrNull();
  if (dbClient) {
    const forwarded = params.req.headers.get("x-forwarded-for");
    const ipAddress = forwarded ? forwarded.split(",")[0]!.trim() : null;
    const userAgent = params.req.headers.get("user-agent")?.slice(0, 512) ?? null;
    await dbClient.pool.query(
      `INSERT INTO sessions (jti, user_id, org_id, user_agent, ip_address, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [jti, params.userId, params.orgId, userAgent, ipAddress, expiresAt.toISOString()]
    );
  }

  const token = await signSessionToken(
    {
      sub: params.userId,
      email: params.email,
      name: params.name,
      orgId: params.orgId,
      role: params.role ?? "owner",
      jti,
    },
    { ttlSec }
  );

  const secure = isRequestSecure(params.req);
  const cookie = buildSessionCookie(token, ttlSec, secure);
  const hintCookie = buildLoggedInHintCookie(ttlSec, secure);

  return {
    token,
    jti,
    expiresAt,
    cookie,
    hintCookie,
    cookies: [cookie, hintCookie],
  };
}

/**
 * Revokes an active session row by JTI in PostgreSQL.
 */
export async function revokeSessionByJti(jti: string): Promise<void> {
  const dbClient = getDbClientOrNull();
  if (!dbClient || !jti) return;
  await dbClient.pool.query(
    `UPDATE sessions SET revoked_at = NOW() WHERE jti = $1 AND revoked_at IS NULL`,
    [jti]
  );
}

/**
 * Converts auth/DB errors into clean JSON HTTP responses without leaking internals.
 */
export function authErrorResponse(err: unknown): Response {
  if (err instanceof AuthHttpError) {
    return Response.json(
      { error: err.code, message: err.message },
      { status: err.status }
    );
  }
  const message = err instanceof Error ? err.message : "Authentication error";
  if (message.includes("DATABASE_URL")) {
    return Response.json(
      { error: "database_unconfigured", message: "Database backend is not configured" },
      { status: 503 }
    );
  }
  return Response.json(
    { error: "internal_auth_error", message: "Request could not be authorized" },
    { status: 500 }
  );
}
