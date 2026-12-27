import crypto from "node:crypto";
import { z } from "zod";
import { authErrorResponse, requireOrgPermission, requireSession } from "@/lib/auth/session";
import { getDbClient, isUuid } from "@/lib/db";
import { encryptSecret } from "@/lib/security/crypto";
import { isAllowedWebhookUrl } from "@/lib/security/ssrf";
import { WEBHOOK_EVENTS } from "@/lib/security/webhooks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CreateWebhookSchema = z.object({
  orgId: z.string().uuid(),
  url: z.string().url().max(1024),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).max(WEBHOOK_EVENTS.length),
  description: z.string().trim().max(240).optional(),
  secret: z.string().min(16).max(256).optional(),
});

export async function GET(req: Request): Promise<Response> {
  try {
    const reqUrl = new URL(req.url);
    const session = await requireSession(req);
    const orgId = reqUrl.searchParams.get("orgId")?.trim() || session.orgId;
    if (!orgId || !isUuid(orgId)) {
      return Response.json(
        { error: "missing_org_id", message: "Valid orgId is required" },
        { status: 400 }
      );
    }

    await requireOrgPermission(req, orgId, "org:manage_members");
    const { pool } = getDbClient();

    const res = await pool.query<{
      id: string;
      org_id: string;
      url: string;
      events: string[];
      active: boolean;
      description: string | null;
      created_at: string;
    }>(
      `SELECT id, org_id, url, events, active, description, created_at
       FROM webhooks
       WHERE org_id = $1
       ORDER BY created_at DESC`,
      [orgId]
    );

    return Response.json({
      webhooks: res.rows.map((r) => ({
        id: r.id,
        orgId: r.org_id,
        url: r.url,
        events: r.events,
        active: r.active,
        description: r.description,
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function POST(req: Request): Promise<Response> {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return Response.json({ error: "invalid_json", message: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = CreateWebhookSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_input", message: parsed.error.issues[0]?.message ?? "Invalid webhook payload" },
        { status: 400 }
      );
    }

    const { session } = await requireOrgPermission(req, parsed.data.orgId, "org:manage_members");

    const safety = await isAllowedWebhookUrl(parsed.data.url);
    if (!safety.ok) {
      return Response.json(
        { error: "ssrf_blocked", message: safety.reason ?? "Blocked webhook URL" },
        { status: 400 }
      );
    }

    const signingSecret = parsed.data.secret ?? crypto.randomBytes(32).toString("hex");
    let encryptedSecret: Buffer;
    try {
      encryptedSecret = encryptSecret(signingSecret);
    } catch (err) {
      return Response.json(
        {
          error: "encryption_unconfigured",
          message: err instanceof Error ? err.message : "INTEGRATION_ENCRYPTION_KEY required",
        },
        { status: 503 }
      );
    }

    const { pool } = getDbClient();
    const res = await pool.query<{
      id: string;
      org_id: string;
      url: string;
      events: string[];
      active: boolean;
      description: string | null;
      created_at: string;
    }>(
      `INSERT INTO webhooks (org_id, url, signing_secret_encrypted, events, active, description, created_by)
       VALUES ($1, $2, $3, $4, true, $5, $6)
       RETURNING id, org_id, url, events, active, description, created_at`,
      [
        parsed.data.orgId,
        parsed.data.url,
        encryptedSecret,
        parsed.data.events,
        parsed.data.description ?? null,
        session.userId,
      ]
    );

    const row = res.rows[0]!;
    return Response.json(
      {
        webhook: {
          id: row.id,
          orgId: row.org_id,
          url: row.url,
          events: row.events,
          active: row.active,
          description: row.description,
          createdAt: row.created_at,
        },
        // Returned once on creation; stored encrypted at rest thereafter.
        signingSecret,
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function DELETE(req: Request): Promise<Response> {
  try {
    const reqUrl = new URL(req.url);
    const id = reqUrl.searchParams.get("id")?.trim() ?? "";
    const orgId = reqUrl.searchParams.get("orgId")?.trim() ?? "";
    if (!isUuid(id) || !isUuid(orgId)) {
      return Response.json(
        { error: "invalid_input", message: "Valid id and orgId query parameters are required" },
        { status: 400 }
      );
    }

    await requireOrgPermission(req, orgId, "org:manage_members");
    const { pool } = getDbClient();
    const res = await pool.query(
      `DELETE FROM webhooks WHERE id = $1 AND org_id = $2`,
      [id, orgId]
    );

    return Response.json({ ok: true, deleted: res.rowCount ?? 0 });
  } catch (err) {
    return authErrorResponse(err);
  }
}
