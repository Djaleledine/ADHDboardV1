import { z } from "zod";
import { authErrorResponse, requireSession } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";
import { encryptCredentials } from "@/lib/security/crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ConnectCalendarSchema = z.object({
  provider: z.enum(["google_calendar", "outlook_365", "cal_com"]),
  accountEmail: z.string().trim().email().max(254).optional(),
  accessToken: z.string().trim().min(1).max(4096).optional(),
  refreshToken: z.string().trim().min(1).max(4096).optional(),
  apiKey: z.string().trim().min(1).max(4096).optional(),
  autoPrepEnabled: z.boolean().default(true),
  orgId: z.string().uuid().optional(),
});

export async function POST(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return Response.json(
        { error: "invalid_json", message: "Invalid JSON body" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const parsed = ConnectCalendarSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_input", message: parsed.error.issues[0]?.message ?? "Invalid calendar payload" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const data = parsed.data;
    if (!data.accessToken && !data.apiKey) {
      return Response.json(
        { error: "missing_credentials", message: "Provide accessToken or apiKey for calendar connection" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    let encryptedTokens: Buffer;
    try {
      const creds: Record<string, string> = {};
      if (data.accessToken) creds.accessToken = data.accessToken;
      if (data.refreshToken) creds.refreshToken = data.refreshToken;
      if (data.apiKey) creds.apiKey = data.apiKey;
      encryptedTokens = encryptCredentials(creds);
    } catch {
      return Response.json(
        { error: "encryption_unconfigured", message: "Server credential encryption key is not configured" },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { pool } = getDbClient();
    const targetOrgId = data.orgId ?? session.orgId;
    if (!targetOrgId) {
      return Response.json(
        { error: "org_required", message: "An organization membership is required to connect a calendar" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const memberCheck = await pool.query<{ role: string }>(
      `SELECT role FROM org_memberships WHERE org_id = $1 AND user_id = $2 LIMIT 1`,
      [targetOrgId, session.userId]
    );
    if (!memberCheck.rows[0]) {
      return Response.json(
        { error: "org_access_denied", message: "Not a member of the requested organization" },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    const accountEmail = (data.accountEmail ?? session.email).toLowerCase();
    const res = await pool.query<{
      id: string;
      provider: string;
      account_email: string | null;
      status: string;
      auto_prep_enabled: boolean;
      updated_at: string | Date;
    }>(
      `INSERT INTO calendar_connections (org_id, user_id, provider, account_email, encrypted_tokens, status, auto_prep_enabled, last_synced_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'active', $6, now(), now())
       ON CONFLICT (user_id, provider, account_email)
       DO UPDATE SET
         org_id = EXCLUDED.org_id,
         encrypted_tokens = EXCLUDED.encrypted_tokens,
         status = 'active',
         auto_prep_enabled = EXCLUDED.auto_prep_enabled,
         updated_at = now()
       RETURNING id, provider, account_email, status, auto_prep_enabled, updated_at`,
      [targetOrgId, session.userId, data.provider, accountEmail, encryptedTokens, data.autoPrepEnabled]
    );

    const row = res.rows[0];
    if (!row) {
      return Response.json(
        { error: "db_error", message: "Failed to save calendar connection" },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }

    return Response.json(
      {
        connection: {
          id: row.id,
          provider: row.provider,
          accountEmail: row.account_email,
          status: row.status,
          autoPrepEnabled: row.auto_prep_enabled,
          updatedAt: new Date(row.updated_at).toISOString(),
        },
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function DELETE(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    const id = new URL(req.url).searchParams.get("id")?.trim();
    if (!id) {
      return Response.json(
        { error: "invalid_input", message: "Query parameter 'id' is required" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { pool } = getDbClient();
    const res = await pool.query<{ id: string }>(
      `UPDATE calendar_connections
       SET status = 'disconnected', updated_at = now()
       WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [id, session.userId]
    );
    const updated = res.rows[0];
    if (!updated) {
      return Response.json(
        { error: "not_found", message: "Calendar connection not found" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return Response.json(
      { disconnected: true, id: updated.id },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
