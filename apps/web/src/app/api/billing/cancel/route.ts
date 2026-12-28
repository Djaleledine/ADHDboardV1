import { z } from "zod";
import { authErrorResponse, requireOrgPermission } from "@/lib/auth/session";
import { cancelStripeSubscriptionAtPeriodEnd, StripeApiError } from "@/lib/billing/stripe";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CancelSchema = z.object({
  orgId: z.string().uuid(),
  reason: z.string().trim().max(500).optional(),
});

function getClientIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return req.headers.get("x-real-ip")?.trim() || null;
}

/**
 * EU mandatory 3-click subscription cancellation (FR Loi Pouvoir d'Achat & DE § 312k BGB).
 * Sets `cancel_at_period_end = true` so paid access continues through `current_period_end`,
 * and records an immutable audit event.
 */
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

  const parsed = CancelSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_input", message: "Valid orgId is required" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { orgId, reason } = parsed.data;

  try {
    const { session } = await requireOrgPermission(req, orgId, "org:manage_billing");
    const { pool } = getDbClient();

    const subRes = await pool.query<{
      id: string;
      stripe_subscription_id: string | null;
      plan: string;
      status: string;
      current_period_end: string | Date | null;
      cancel_at_period_end: boolean;
    }>(
      `SELECT id, stripe_subscription_id, plan, status, current_period_end, cancel_at_period_end
       FROM org_subscriptions
       WHERE org_id = $1
       LIMIT 1`,
      [orgId]
    );

    const sub = subRes.rows[0];
    if (!sub) {
      return Response.json(
        { error: "subscription_not_found", message: "No active subscription found for this organization" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    let updatedPeriodEnd = sub.current_period_end ? new Date(sub.current_period_end).toISOString() : null;

    if (sub.stripe_subscription_id && !sub.cancel_at_period_end) {
      const stripeRes = await cancelStripeSubscriptionAtPeriodEnd({
        subscriptionId: sub.stripe_subscription_id,
      });
      if (typeof stripeRes.current_period_end === "number") {
        updatedPeriodEnd = new Date(stripeRes.current_period_end * 1000).toISOString();
      }
    }

    await pool.query(
      `UPDATE org_subscriptions
       SET cancel_at_period_end = true,
           canceled_at = COALESCE(canceled_at, NOW()),
           current_period_end = COALESCE($2::timestamptz, current_period_end),
           updated_at = NOW()
       WHERE id = $1`,
      [sub.id, updatedPeriodEnd]
    );

    await pool.query(
      `INSERT INTO audit_logs (org_id, actor_user_id, actor_email, action, target_type, target_id, outcome, severity, ip_address, user_agent, metadata)
       VALUES ($1, $2, $3, 'billing.subscription_canceled_at_period_end', 'subscription', $4, 'success', 3, $5, $6, $7::jsonb)`,
      [
        orgId,
        session.userId,
        session.email,
        sub.id,
        getClientIp(req),
        req.headers.get("user-agent")?.slice(0, 512) ?? null,
        JSON.stringify({
          plan: sub.plan,
          currentPeriodEnd: updatedPeriodEnd,
          reason: reason ?? null,
        }),
      ]
    );

    return Response.json(
      {
        ok: true,
        subscriptionId: sub.id,
        plan: sub.plan,
        cancelAtPeriodEnd: true,
        currentPeriodEnd: updatedPeriodEnd,
        message: "Your subscription is scheduled to cancel at the end of the current billing period. You retain full access until then.",
      },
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
