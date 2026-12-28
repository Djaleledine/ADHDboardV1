import crypto from "node:crypto";
import { authErrorResponse, requireOrgPermission, requireSession } from "@/lib/auth/session";
import { getDbClient, isUuid } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Admin/Owner-only downloadable Compliance Evidence Pack (EU GDPR / SOC 2 / ISO 27001).
 * Includes RBAC matrix snapshot, active share tokens, SCIM token inventory, audit summary,
 * and a SHA-256 integrity checksum.
 */
export async function GET(req: Request): Promise<Response> {
  try {
    const reqUrl = new URL(req.url);
    const session = await requireSession(req);
    const orgId = reqUrl.searchParams.get("orgId")?.trim() || session.orgId;

    if (!orgId || !isUuid(orgId)) {
      return Response.json(
        { error: "missing_org_id", message: "A valid orgId is required" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    // Require owner/admin privilege (org:manage_sso is exclusive to owner & admin)
    await requireOrgPermission(req, orgId, "org:manage_sso");
    const { pool } = getDbClient();

    const [orgRes, membersRes, sharesRes, scimRes, auditRes] = await Promise.all([
      pool.query<{
        id: string;
        name: string;
        slug: string;
        plan: string;
        sso_enforced: boolean;
        eu_ai_only: boolean;
        billing_country: string | null;
        vat_verified: boolean;
        created_at: string | Date;
      }>(
        `SELECT id, name, slug, plan, sso_enforced, eu_ai_only, billing_country, vat_verified, created_at
         FROM organizations
         WHERE id = $1
         LIMIT 1`,
        [orgId]
      ),
      pool.query<{
        user_id: string;
        email: string;
        name: string;
        role: string;
        disabled_at: string | Date | null;
        joined_at: string | Date;
      }>(
        `SELECT u.id AS user_id, u.email, u.name, om.role, u.disabled_at, om.created_at AS joined_at
         FROM org_memberships om
         JOIN users u ON u.id = om.user_id
         WHERE om.org_id = $1
         ORDER BY om.created_at ASC`,
        [orgId]
      ),
      pool.query<{
        id: string;
        board_id: string;
        label: string;
        role: string;
        expires_at: string | Date;
        revoked_at: string | Date | null;
        created_at: string | Date;
      }>(
        `SELECT bst.id, bst.board_id, bst.label, bst.role, bst.expires_at, bst.revoked_at, bst.created_at
         FROM board_share_tokens bst
         JOIN boards b ON b.id = bst.board_id
         WHERE b.org_id = $1
           AND bst.revoked_at IS NULL
           AND bst.expires_at > NOW()
         ORDER BY bst.created_at DESC`,
        [orgId]
      ),
      pool.query<{
        id: string;
        label: string;
        last_used_at: string | Date | null;
        expires_at: string | Date | null;
        revoked_at: string | Date | null;
        created_at: string | Date;
      }>(
        `SELECT id, label, last_used_at, expires_at, revoked_at, created_at
         FROM scim_tokens
         WHERE org_id = $1
         ORDER BY created_at DESC`,
        [orgId]
      ),
      pool.query<{
        action: string;
        outcome: string;
        cnt: string | number;
      }>(
        `SELECT action, outcome, COUNT(*)::int AS cnt
         FROM audit_logs
         WHERE org_id = $1
         GROUP BY action, outcome
         ORDER BY cnt DESC
         LIMIT 50`,
        [orgId]
      ),
    ]);

    const org = orgRes.rows[0];
    if (!org) {
      return Response.json(
        { error: "org_not_found", message: "Organization not found" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const bodyPayload = {
      schemaVersion: "1.0",
      generatedAt: new Date().toISOString(),
      dataResidency: "EU (Vercel fra1 / Railway ams)",
      organization: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        plan: org.plan,
        ssoEnforced: org.sso_enforced,
        euAiOnly: org.eu_ai_only,
        billingCountry: org.billing_country,
        vatVerified: org.vat_verified,
        createdAt: new Date(org.created_at).toISOString(),
      },
      rbacSnapshot: membersRes.rows.map((m) => ({
        userId: m.user_id,
        email: m.email,
        name: m.name,
        role: m.role,
        active: !m.disabled_at,
        joinedAt: new Date(m.joined_at).toISOString(),
      })),
      activeShareLinks: sharesRes.rows.map((s) => ({
        id: s.id,
        boardId: s.board_id,
        label: s.label,
        role: s.role,
        expiresAt: new Date(s.expires_at).toISOString(),
        createdAt: new Date(s.created_at).toISOString(),
      })),
      scimTokens: scimRes.rows.map((t) => ({
        id: t.id,
        label: t.label,
        active: !t.revoked_at && (!t.expires_at || new Date(t.expires_at).getTime() > Date.now()),
        lastUsedAt: t.last_used_at ? new Date(t.last_used_at).toISOString() : null,
        expiresAt: t.expires_at ? new Date(t.expires_at).toISOString() : null,
        createdAt: new Date(t.created_at).toISOString(),
      })),
      auditLogSummary: auditRes.rows.map((a) => ({
        action: a.action,
        outcome: a.outcome,
        count: Number(a.cnt),
      })),
    };

    const canonicalJson = JSON.stringify(bodyPayload);
    const sha256Checksum = crypto.createHash("sha256").update(canonicalJson, "utf8").digest("hex");

    const pack = {
      ...bodyPayload,
      integrity: {
        algorithm: "SHA-256",
        checksum: sha256Checksum,
      },
    };

    const dateStamp = new Date().toISOString().slice(0, 10);
    return new Response(JSON.stringify(pack, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="velocanvas-compliance-pack-${org.slug}-${dateStamp}.json"`,
        "X-Content-Checksum-SHA256": sha256Checksum,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}
