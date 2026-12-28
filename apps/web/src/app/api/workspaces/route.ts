import crypto from "node:crypto";
import { z } from "zod";
import { authErrorResponse, requireOrgPermission, requireSession } from "@/lib/auth/session";
import { getDbClient, slugify } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CompanyTabSchema = z.enum([
  "sales",
  "engineering",
  "product_ops",
  "agencies",
  "regulated_enterprise",
]);

const CreateWorkspaceSchema = z.object({
  orgId: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  slug: z.string().trim().min(1).max(64).optional(),
  defaultCompanyTab: CompanyTabSchema.optional(),
});

export async function GET(req: Request): Promise<Response> {
  try {
    const reqUrl = new URL(req.url);
    const orgIdParam = reqUrl.searchParams.get("orgId")?.trim() || null;

    if (orgIdParam) {
      await requireOrgPermission(req, orgIdParam, "board:read");
    }
    const session = await requireSession(req);
    const { pool } = getDbClient();

    const targetOrgId = orgIdParam ?? session.orgId;
    const res = targetOrgId
      ? await pool.query<{
          id: string;
          org_id: string;
          name: string;
          slug: string;
          default_company_tab: string;
          created_at: string;
        }>(
          `SELECT w.id, w.org_id, w.name, w.slug, w.default_company_tab, w.created_at
           FROM workspaces w
           JOIN org_memberships om ON om.org_id = w.org_id
           WHERE w.org_id = $1 AND om.user_id = $2
           ORDER BY w.created_at ASC`,
          [targetOrgId, session.userId]
        )
      : await pool.query<{
          id: string;
          org_id: string;
          name: string;
          slug: string;
          default_company_tab: string;
          created_at: string;
        }>(
          `SELECT w.id, w.org_id, w.name, w.slug, w.default_company_tab, w.created_at
           FROM workspaces w
           JOIN org_memberships om ON om.org_id = w.org_id
           WHERE om.user_id = $1
           ORDER BY w.created_at ASC`,
          [session.userId]
        );

    return Response.json({
      workspaces: res.rows.map((r) => ({
        id: r.id,
        orgId: r.org_id,
        name: r.name,
        slug: r.slug,
        defaultCompanyTab: r.default_company_tab,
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

    const parsed = CreateWorkspaceSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_input", message: "Valid orgId and workspace name are required" },
        { status: 400 }
      );
    }

    const { session } = await requireOrgPermission(req, parsed.data.orgId, "workspace:manage");
    const { pool } = getDbClient();

    const baseSlug = slugify(parsed.data.slug ?? parsed.data.name, "workspace");
    const slug = `${baseSlug}-${crypto.randomBytes(2).toString("hex")}`;

    const res = await pool.query<{
      id: string;
      org_id: string;
      name: string;
      slug: string;
      default_company_tab: string;
      created_at: string;
    }>(
      `INSERT INTO workspaces (org_id, name, slug, default_company_tab, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, org_id, name, slug, default_company_tab, created_at`,
      [
        parsed.data.orgId,
        parsed.data.name,
        slug,
        parsed.data.defaultCompanyTab ?? "engineering",
        session.userId,
      ]
    );
    const ws = res.rows[0]!;

    return Response.json(
      {
        workspace: {
          id: ws.id,
          orgId: ws.org_id,
          name: ws.name,
          slug: ws.slug,
          defaultCompanyTab: ws.default_company_tab,
          createdAt: ws.created_at,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
