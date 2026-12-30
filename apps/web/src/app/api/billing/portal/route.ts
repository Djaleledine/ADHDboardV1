import { z } from "zod";
import { authErrorResponse, requireOrgPermission } from "@/lib/auth/session";
import { createBillingPortalSession, StripeApiError } from "@/lib/billing/stripe";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PortalSchema = z.object({
  orgId: z.string().uuid(),
  returnUrl: z.string().url().optional(),
});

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

  const parsed = PortalSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_input", message: "Valid orgId is required" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    await requireOrgPermission(req, parsed.data.orgId, "org:manage_billing");
    const { pool } = getDbClient();

    const orgRes = await pool.query<{ stripe_customer_id: string | null }>(
      `SELECT stripe_customer_id FROM organizations WHERE id = $1 LIMIT 1`,
      [parsed.data.orgId]
    );
    const customerId = orgRes.rows[0]?.stripe_customer_id;
    if (!customerId) {
      return Response.json(
        { error: "no_billing_customer", message: "No Stripe billing customer exists for this organization yet." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const origin = (
      process.env.NEXT_PUBLIC_APP_URL?.trim() || new URL(req.url).origin
    ).replace(/\/+$/, "");
    const allowedOrigin = new URL(origin).origin;
    let returnUrl = `${origin}/settings/billing`;
    if (parsed.data.returnUrl) {
      try {
        if (new URL(parsed.data.returnUrl).origin === allowedOrigin) {
          returnUrl = parsed.data.returnUrl;
        }
      } catch {
        // Keep safe default returnUrl
      }
    }

    const portal = await createBillingPortalSession({ customerId, returnUrl });
    return Response.json(
      { ok: true, url: portal.url },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof StripeApiError) {
      return Response.json(
        { error: err.code, message: err.message },
        { status: err.status >= 400 && err.status < 600 ? err.status : 502 }
      );
    }
    return authErrorResponse(err);
  }
}
