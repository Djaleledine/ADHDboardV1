import crypto from "node:crypto";
import { z } from "zod";
import { authErrorResponse, requireSession } from "@/lib/auth/session";
import { getDbClient, slugify } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CreateOrgSchema = z.object({
  name: z.string().trim().min(1).max(120),
  slug: z.string().trim().min(1).max(64).optional(),
});

export async function GET(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    const { pool } = getDbClient();

    const res = await pool.query<{
      id: string;
      name: string;
      slug: string;
      plan: string;
      sso_enforced: boolean;
      role: string;
      created_at: string;
    }>(
      `SELECT o.id, o.name, o.slug, o.plan, o.sso_enforced, om.role, o.created_at
       FROM organizations o
       JOIN org_memberships om ON om.org_id = o.id
       WHERE om.user_id = $1
       ORDER BY o.created_at ASC`,
      [session.userId]
    );

    return Response.json({
      organizations: res.rows.map((r) => ({
        id: r.id,
        name: r.name,
        slug: r.slug,
        plan: r.plan,
        ssoEnforced: r.sso_enforced,
        role: r.role,
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function POST(req: Request): Promise<Response> {
  try {
    const session = await requireSession(req);
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return Response.json({ error: "invalid_json", message: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = CreateOrgSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: "invalid_input", message: "Organization name is required" },
        { status: 400 }
      );
    }

    const { pool } = getDbClient();
    const baseSlug = slugify(parsed.data.slug ?? parsed.data.name, "org");
    const slug = `${baseSlug}-${crypto.randomBytes(2).toString("hex")}`;

    const orgRes = await pool.query<{
      id: string;
      name: string;
      slug: string;
      plan: string;
      created_at: string;
    }>(
      `INSERT INTO organizations (name, slug, plan)
       VALUES ($1, $2, 'free')
       RETURNING id, name, slug, plan, created_at`,
      [parsed.data.name, slug]
    );
    const org = orgRes.rows[0]!;

    await pool.query(
      `INSERT INTO org_memberships (org_id, user_id, role)
       VALUES ($1, $2, 'owner')`,
      [org.id, session.userId]
    );

    const wsRes = await pool.query<{ id: string }>(
      `INSERT INTO workspaces (org_id, name, slug, default_company_tab, created_by)
       VALUES ($1, 'General', 'general', 'engineering', $2)
       RETURNING id`,
      [org.id, session.userId]
    );

    return Response.json(
      {
        organization: {
          id: org.id,
          name: org.name,
          slug: org.slug,
          plan: org.plan,
          role: "owner",
          defaultWorkspaceId: wsRes.rows[0]!.id,
          createdAt: org.created_at,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
