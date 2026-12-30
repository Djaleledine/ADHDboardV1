import { authErrorResponse } from "@/lib/auth/session";
import { isPlanId, PLANS_EUR, verifyStripeWebhookSignature } from "@/lib/billing/stripe";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface StripeEventPayload {
  id: string;
  type: string;
  data: {
    object: Record<string, unknown>;
  };
}

function toIsoFromUnix(value: unknown): string | null {
  return typeof value === "number" && Number.isFinite(value)
    ? new Date(value * 1000).toISOString()
    : null;
}

export async function POST(req: Request): Promise<Response> {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim() || "";
  const signatureHeader = req.headers.get("stripe-signature");
  const rawBody = await req.text();

  const verification = verifyStripeWebhookSignature(rawBody, signatureHeader, webhookSecret);
  if (!verification.valid) {
    return Response.json(
      { error: "invalid_signature", message: verification.error || "Invalid Stripe signature" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  let event: StripeEventPayload;
  try {
    event = JSON.parse(rawBody) as StripeEventPayload;
  } catch {
    return Response.json(
      { error: "invalid_json", message: "Invalid webhook payload" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const { pool } = getDbClient();
    const obj = event.data?.object ?? {};

    if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      const metadata = (obj.metadata as Record<string, unknown> | undefined) ?? {};
      const orgId = typeof metadata.org_id === "string" ? metadata.org_id : null;
      const stripeSubId = typeof obj.id === "string" ? obj.id : null;
      const customerId = typeof obj.customer === "string" ? obj.customer : null;
      const rawPlan = typeof metadata.plan === "string" ? metadata.plan : "team";
      const plan = isPlanId(rawPlan) ? rawPlan : "team";
      const rawInterval = typeof metadata.interval === "string" ? metadata.interval : "month";
      const interval = rawInterval === "year" ? "year" : "month";
      const status =
        event.type === "customer.subscription.deleted"
          ? "canceled"
          : typeof obj.status === "string"
            ? obj.status
            : "active";
      const cancelAtPeriodEnd = Boolean(obj.cancel_at_period_end);
      const currentPeriodStart = toIsoFromUnix(obj.current_period_start);
      const currentPeriodEnd = toIsoFromUnix(obj.current_period_end);
      const canceledAt = toIsoFromUnix(obj.canceled_at);

      if (orgId && stripeSubId) {
        const planDef = PLANS_EUR[plan];
        await pool.query(
          `INSERT INTO org_subscriptions (
             org_id, stripe_subscription_id, stripe_customer_id, plan, billing_interval,
             status, cancel_at_period_end, canceled_at, current_period_start, current_period_end, updated_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz, $9::timestamptz, $10::timestamptz, NOW())
           ON CONFLICT (org_id) DO UPDATE SET
             stripe_subscription_id = EXCLUDED.stripe_subscription_id,
             stripe_customer_id = COALESCE(EXCLUDED.stripe_customer_id, org_subscriptions.stripe_customer_id),
             plan = EXCLUDED.plan,
             billing_interval = EXCLUDED.billing_interval,
             status = EXCLUDED.status,
             cancel_at_period_end = EXCLUDED.cancel_at_period_end,
             canceled_at = EXCLUDED.canceled_at,
             current_period_start = COALESCE(EXCLUDED.current_period_start, org_subscriptions.current_period_start),
             current_period_end = COALESCE(EXCLUDED.current_period_end, org_subscriptions.current_period_end),
             updated_at = NOW()`,
          [
            orgId,
            stripeSubId,
            customerId,
            plan,
            interval,
            status,
            cancelAtPeriodEnd,
            canceledAt,
            currentPeriodStart,
            currentPeriodEnd,
          ]
        );

        // Mirror active plan & limits directly onto organizations (0002 widens plan CHECK to include 'business')
        const orgPlan = status === "canceled" ? "free" : plan;
        const activeDef = status === "canceled" ? PLANS_EUR.free : planDef;
        await pool.query(
          `UPDATE organizations
           SET plan = $2,
               seat_limit = $3,
               storage_limit_bytes = $4,
               stripe_customer_id = COALESCE($5, stripe_customer_id),
               updated_at = NOW()
           WHERE id = $1`,
          [orgId, orgPlan, activeDef.seatLimit, activeDef.storageLimitBytes, customerId]
        );
      }
    } else if (event.type === "invoice.paid" || event.type === "invoice.payment_failed") {
      const stripeInvoiceId = typeof obj.id === "string" ? obj.id : null;
      const customerId = typeof obj.customer === "string" ? obj.customer : null;
      const invoiceNumber =
        typeof obj.number === "string" && obj.number
          ? obj.number
          : stripeInvoiceId
            ? `INV-${stripeInvoiceId}`
            : null;
      const subtotalCents = typeof obj.subtotal === "number" ? Math.max(0, Math.round(obj.subtotal)) : 0;
      const taxCents = typeof obj.tax === "number" ? Math.max(0, Math.round(obj.tax)) : 0;
      const totalCents = typeof obj.total === "number" ? Math.max(0, Math.round(obj.total)) : subtotalCents + taxCents;
      const currency = typeof obj.currency === "string" ? obj.currency.toLowerCase() : "eur";
      const hostedInvoiceUrl = typeof obj.hosted_invoice_url === "string" ? obj.hosted_invoice_url : null;
      const invoicePdfUrl = typeof obj.invoice_pdf === "string" ? obj.invoice_pdf : null;
      const status = event.type === "invoice.paid" ? "paid" : "open";
      const paidAt = event.type === "invoice.paid" ? new Date().toISOString() : null;

      if (stripeInvoiceId && invoiceNumber && customerId) {
        const orgRes = await pool.query<{ id: string; vat_id: string | null; billing_country: string | null }>(
          `SELECT id, vat_id, billing_country FROM organizations WHERE stripe_customer_id = $1 LIMIT 1`,
          [customerId]
        );
        const org = orgRes.rows[0];
        if (org) {
          const subRes = await pool.query<{ id: string }>(
            `SELECT id FROM org_subscriptions WHERE org_id = $1 LIMIT 1`,
            [org.id]
          );
          await pool.query(
            `INSERT INTO billing_invoices (
               org_id, subscription_id, stripe_invoice_id, invoice_number, status,
               currency, subtotal_cents, tax_cents, total_cents, vat_id,
               reverse_charge, billing_country, hosted_invoice_url, invoice_pdf_url, paid_at
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::timestamptz)
             ON CONFLICT (stripe_invoice_id) DO UPDATE SET
               status = EXCLUDED.status,
               tax_cents = EXCLUDED.tax_cents,
               total_cents = EXCLUDED.total_cents,
               hosted_invoice_url = COALESCE(EXCLUDED.hosted_invoice_url, billing_invoices.hosted_invoice_url),
               invoice_pdf_url = COALESCE(EXCLUDED.invoice_pdf_url, billing_invoices.invoice_pdf_url),
               paid_at = COALESCE(EXCLUDED.paid_at, billing_invoices.paid_at)`,
            [
              org.id,
              subRes.rows[0]?.id ?? null,
              stripeInvoiceId,
              invoiceNumber,
              status,
              currency,
              subtotalCents,
              taxCents,
              totalCents,
              org.vat_id,
              taxCents === 0 && Boolean(org.vat_id),
              org.billing_country,
              hostedInvoiceUrl,
              invoicePdfUrl,
              paidAt,
            ]
          );
        }
      }
    }

    return Response.json(
      { received: true, eventId: event.id, type: event.type },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
