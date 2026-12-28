import { z } from "zod";
import { authErrorResponse, requireOrgPermission } from "@/lib/auth/session";
import {
  createEuCheckoutSession,
  createStripeCustomer,
  resolveStripePriceId,
  StripeApiError,
} from "@/lib/billing/stripe";
import { validateEuVatId } from "@/lib/billing/vat";
import { getDbClient } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CheckoutSchema = z.object({
  orgId: z.string().uuid(),
  plan: z.enum(["team", "business"]),
  interval: z.enum(["month", "year"]).default("month"),
  quantity: z.number().int().min(1).max(1000).default(1),
  isB2B: z.boolean().default(false),
  vatId: z.string().trim().max(32).optional(),
  billingCountry: z.string().trim().length(2).optional(),
  withdrawalWaiverAccepted: z.boolean().optional(),
  successUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional(),
});

function getClientIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return req.headers.get("x-real-ip")?.trim() || null;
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

  const parsed = CheckoutSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_input", message: parsed.error.issues[0]?.message || "Invalid checkout request" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { orgId, plan, interval, quantity, isB2B, vatId, billingCountry, withdrawalWaiverAccepted } =
    parsed.data;

  // EU Consumer Rights Directive: B2C digital services require explicit 14-day withdrawal waiver
  if (!isB2B && withdrawalWaiverAccepted !== true) {
    return Response.json(
      {
        error: "withdrawal_waiver_required",
        message:
          "EU consumer orders require explicit acknowledgement to waive the 14-day withdrawal period for immediate digital access.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const { session } = await requireOrgPermission(req, orgId, "org:manage_billing");
    const { pool } = getDbClient();

    let validatedVat: { normalizedVatId: string; countryCode: string | null; reverseChargeEligible: boolean } | null =
      null;
    if (vatId && vatId.length > 0) {
      const check = await validateEuVatId(vatId);
      if (!check.valid) {
        return Response.json(
          {
            error: "invalid_vat_id",
            status: check.status,
            message: check.error || "Invalid EU VAT ID",
          },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }
      validatedVat = {
        normalizedVatId: check.normalizedVatId,
        countryCode: check.countryCode,
        reverseChargeEligible: check.reverseChargeEligible,
      };
    }

    const orgRes = await pool.query<{
      id: string;
      name: string;
      stripe_customer_id: string | null;
      billing_country: string | null;
    }>(
      `SELECT id, name, stripe_customer_id, billing_country FROM organizations WHERE id = $1 LIMIT 1`,
      [orgId]
    );
    const org = orgRes.rows[0];
    if (!org) {
      return Response.json(
        { error: "org_not_found", message: "Organization not found" },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    let customerId = org.stripe_customer_id;
    if (!customerId) {
      const created = await createStripeCustomer({
        email: session.email,
        name: org.name,
        orgId,
        country: billingCountry?.toUpperCase() || validatedVat?.countryCode || org.billing_country || undefined,
        vatId: validatedVat?.normalizedVatId,
      });
      customerId = created.id;
      await pool.query(
        `UPDATE organizations
         SET stripe_customer_id = $2,
             vat_id = COALESCE($3, vat_id),
             vat_verified = CASE WHEN $3 IS NOT NULL THEN true ELSE vat_verified END,
             billing_country = COALESCE($4, billing_country),
             updated_at = NOW()
         WHERE id = $1`,
        [
          orgId,
          customerId,
          validatedVat?.normalizedVatId ?? null,
          billingCountry?.toUpperCase() || validatedVat?.countryCode || null,
        ]
      );
    } else if (validatedVat || billingCountry) {
      await pool.query(
        `UPDATE organizations
         SET vat_id = COALESCE($2, vat_id),
             vat_verified = CASE WHEN $2 IS NOT NULL THEN true ELSE vat_verified END,
             billing_country = COALESCE($3, billing_country),
             updated_at = NOW()
         WHERE id = $1`,
        [orgId, validatedVat?.normalizedVatId ?? null, billingCountry?.toUpperCase() || validatedVat?.countryCode || null]
      );
    }

    if (!isB2B && withdrawalWaiverAccepted === true) {
      await pool.query(
        `INSERT INTO consent_records (user_id, org_id, purpose, granted, policy_version, ip_address, user_agent, metadata)
         VALUES ($1, $2, 'withdrawal_waiver', true, '1.0', $3, $4, $5::jsonb)`,
        [
          session.userId,
          orgId,
          getClientIp(req),
          req.headers.get("user-agent")?.slice(0, 512) ?? null,
          JSON.stringify({ plan, interval, quantity }),
        ]
      );
    }

    const origin = (
      process.env.NEXT_PUBLIC_APP_URL?.trim() || new URL(req.url).origin
    ).replace(/\/+$/, "");
    const allowedOrigin = new URL(origin).origin;
    const isSameOriginUrl = (candidate: string | undefined): candidate is string => {
      if (!candidate) return false;
      try {
        return new URL(candidate).origin === allowedOrigin;
      } catch {
        return false;
      }
    };
    const safeSuccessUrl = isSameOriginUrl(parsed.data.successUrl)
      ? parsed.data.successUrl
      : `${origin}/settings/billing?checkout=success`;
    const safeCancelUrl = isSameOriginUrl(parsed.data.cancelUrl)
      ? parsed.data.cancelUrl
      : `${origin}/settings/billing?checkout=canceled`;

    const checkout = await createEuCheckoutSession({
      customerId,
      orgId,
      plan,
      interval,
      quantity,
      successUrl: safeSuccessUrl,
      cancelUrl: safeCancelUrl,
      priceId: resolveStripePriceId(plan, interval),
      isB2B,
      vatId: validatedVat?.normalizedVatId,
    });

    return Response.json(
      {
        ok: true,
        sessionId: checkout.id,
        url: checkout.url,
        vat: validatedVat,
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
