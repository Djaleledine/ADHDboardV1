import { z } from "zod";
import { authErrorResponse, requireSession } from "@/lib/auth/session";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ConsentPurposes = [
  "tos",
  "privacy_policy",
  "ai_processing",
  "withdrawal_waiver",
  "marketing",
  "analytics",
  "dpa",
] as const;

const RecordConsentSchema = z.object({
  purpose: z.enum(ConsentPurposes),
  granted: z.boolean(),
  policyVersion: z.string().trim().min(1).max(32).default("1.0"),
  orgId: z.string().uuid().optional(),
  metadata: z.record(z.unknown()).optional(),
});

function getClientIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return req.headers.get("x-real-ip")?.trim() || null;
}

export async function GET(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    const { pool } = getDbClient();

    const res = await pool.query<{
      id: string;
      org_id: string | null;
      purpose: string;
      granted: boolean;
      policy_version: string;
      metadata: Record<string, unknown>;
      created_at: string | Date;
      revoked_at: string | Date | null;
    }>(
      `SELECT id, org_id, purpose, granted, policy_version, metadata, created_at, revoked_at
       FROM consent_records
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [session.userId]
    );

    const latestByPurpose: Record<string, { granted: boolean; policyVersion: string; updatedAt: string }> = {};
    for (const row of res.rows) {
      if (!latestByPurpose[row.purpose]) {
        latestByPurpose[row.purpose] = {
          granted: row.granted && !row.revoked_at,
          policyVersion: row.policy_version,
          updatedAt: new Date(row.revoked_at ?? row.created_at).toISOString(),
        };
      }
    }

    return Response.json(
      {
        latest: latestByPurpose,
        history: res.rows.map((r) => ({
          id: r.id,
          orgId: r.org_id,
          purpose: r.purpose,
          granted: r.granted,
          policyVersion: r.policy_version,
          metadata: r.metadata,
          createdAt: new Date(r.created_at).toISOString(),
          revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
        })),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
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

  const parsed = RecordConsentSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_input", message: parsed.error.issues[0]?.message || "Invalid consent payload" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const session = await requireSession(req);
    const { pool } = getDbClient();

    const { purpose, granted, policyVersion, orgId, metadata } = parsed.data;
    if (orgId) {
      const memCheck = await pool.query(
        `SELECT 1 FROM org_memberships WHERE org_id = $1 AND user_id = $2 LIMIT 1`,
        [orgId, session.userId]
      );
      if (!memCheck.rows[0]) {
        return Response.json(
          { error: "org_access_denied", message: "You are not a member of the specified organization" },
          { status: 403, headers: { "Cache-Control": "no-store" } }
        );
      }
    }
    const effectiveOrgId = orgId ?? session.orgId ?? null;

    if (!granted) {
      await pool.query(
        `UPDATE consent_records
         SET revoked_at = NOW()
         WHERE user_id = $1 AND purpose = $2 AND granted = true AND revoked_at IS NULL`,
        [session.userId, purpose]
      );
    }

    const inserted = await pool.query<{
      id: string;
      purpose: string;
      granted: boolean;
      policy_version: string;
      created_at: string | Date;
    }>(
      `INSERT INTO consent_records (user_id, org_id, purpose, granted, policy_version, ip_address, user_agent, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
       RETURNING id, purpose, granted, policy_version, created_at`,
      [
        session.userId,
        effectiveOrgId,
        purpose,
        granted,
        policyVersion,
        getClientIp(req),
        req.headers.get("user-agent")?.slice(0, 512) ?? null,
        JSON.stringify(metadata ?? {}),
      ]
    );

    const row = inserted.rows[0]!;
    return Response.json(
      {
        ok: true,
        consent: {
          id: row.id,
          purpose: row.purpose,
          granted: row.granted,
          policyVersion: row.policy_version,
          createdAt: new Date(row.created_at).toISOString(),
        },
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
