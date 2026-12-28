import crypto from "node:crypto";

const STRIPE_API_BASE = "https://api.stripe.com/v1";

export type PlanId = "free" | "team" | "business" | "enterprise";
export type BillingInterval = "month" | "year";

export interface PlanDefinitionEur {
  id: PlanId;
  name: string;
  monthlyEurCents: number | null;
  annualMonthlyEurCents: number | null;
  seatLimit: number;
  boardLimit: number | null; // null = unlimited
  storageLimitBytes: number;
  euAiOnly: boolean;
  ssoEnabled: boolean;
  whiteLabelEnabled: boolean;
  dlpWatermarksEnabled: boolean;
}

export const PLANS_EUR: Readonly<Record<PlanId, PlanDefinitionEur>> = {
  free: {
    id: "free",
    name: "Free",
    monthlyEurCents: 0,
    annualMonthlyEurCents: 0,
    seatLimit: 3,
    boardLimit: 3,
    storageLimitBytes: 512 * 1024 * 1024, // 512 MB
    euAiOnly: true,
    ssoEnabled: false,
    whiteLabelEnabled: false,
    dlpWatermarksEnabled: false,
  },
  team: {
    id: "team",
    name: "Team",
    monthlyEurCents: 1200, // €12/seat/mo
    annualMonthlyEurCents: 1000, // €10/seat/mo billed annually
    seatLimit: 250,
    boardLimit: null,
    storageLimitBytes: 25 * 1024 * 1024 * 1024, // 25 GB
    euAiOnly: true,
    ssoEnabled: false,
    whiteLabelEnabled: false,
    dlpWatermarksEnabled: false,
  },
  business: {
    id: "business",
    name: "Business",
    monthlyEurCents: 2200, // €22/seat/mo
    annualMonthlyEurCents: 1900, // €19/seat/mo billed annually
    seatLimit: 1000,
    boardLimit: null,
    storageLimitBytes: 100 * 1024 * 1024 * 1024, // 100 GB
    euAiOnly: true,
    ssoEnabled: true,
    whiteLabelEnabled: true,
    dlpWatermarksEnabled: true,
  },
  enterprise: {
    id: "enterprise",
    name: "Enterprise",
    monthlyEurCents: null,
    annualMonthlyEurCents: null,
    seatLimit: 100_000,
    boardLimit: null,
    storageLimitBytes: 10 * 1024 * 1024 * 1024 * 1024, // 10 TB default quota
    euAiOnly: true,
    ssoEnabled: true,
    whiteLabelEnabled: true,
    dlpWatermarksEnabled: true,
  },
};

export function isPlanId(value: string): value is PlanId {
  return value === "free" || value === "team" || value === "business" || value === "enterprise";
}

export function resolveStripePriceId(plan: PlanId, interval: BillingInterval): string | null {
  if (plan === "team") {
    return (
      (interval === "year"
        ? process.env.STRIPE_PRICE_TEAM_ANNUAL
        : process.env.STRIPE_PRICE_TEAM_MONTHLY
      )?.trim() || null
    );
  }
  if (plan === "business") {
    return (
      (interval === "year"
        ? process.env.STRIPE_PRICE_BUSINESS_ANNUAL
        : process.env.STRIPE_PRICE_BUSINESS_MONTHLY
      )?.trim() || null
    );
  }
  return null;
}

export class StripeApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "StripeApiError";
    this.status = status;
    this.code = code;
  }
}

export function encodeStripeForm(
  obj: Record<string, unknown>,
  prefix = "",
  out = new URLSearchParams()
): URLSearchParams {
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined || value === null) continue;
    const fullKey = prefix ? `${prefix}[${key}]` : key;
    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        if (item === undefined || item === null) return;
        const itemKey = `${fullKey}[${index}]`;
        if (typeof item === "object") {
          encodeStripeForm(item as Record<string, unknown>, itemKey, out);
        } else {
          out.append(itemKey, String(item));
        }
      });
    } else if (typeof value === "object") {
      encodeStripeForm(value as Record<string, unknown>, fullKey, out);
    } else {
      out.append(fullKey, String(value));
    }
  }
  return out;
}

function resolveStripeSecretKey(override?: string): string {
  const key = (override ?? process.env.STRIPE_SECRET_KEY ?? "").trim();
  if (!key) {
    throw new StripeApiError(503, "stripe_unconfigured", "STRIPE_SECRET_KEY is not configured");
  }
  return key;
}

export async function stripeRequest<T = Record<string, unknown>>(
  path: string,
  options: {
    method?: "GET" | "POST" | "DELETE";
    body?: Record<string, unknown>;
    secretKey?: string;
    idempotencyKey?: string;
    fetchImpl?: typeof fetch;
  } = {}
): Promise<T> {
  const secretKey = resolveStripeSecretKey(options.secretKey);
  const method = options.method ?? "GET";
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secretKey}`,
  };
  if (options.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }

  let body: string | undefined;
  if (options.body && method !== "GET") {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = encodeStripeForm(options.body).toString();
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const res = await fetchFn(`${STRIPE_API_BASE}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body } : {}),
    signal: AbortSignal.timeout(15_000),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    error?: { message?: string; code?: string; type?: string };
  } & T;

  if (!res.ok) {
    throw new StripeApiError(
      res.status,
      payload.error?.code || payload.error?.type || "stripe_error",
      payload.error?.message || `Stripe API error (${res.status})`
    );
  }
  return payload;
}

export async function createStripeCustomer(params: {
  email: string;
  name: string;
  orgId: string;
  country?: string;
  vatId?: string;
  secretKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ id: string }> {
  return stripeRequest<{ id: string }>("/customers", {
    method: "POST",
    secretKey: params.secretKey,
    fetchImpl: params.fetchImpl,
    idempotencyKey: `org-customer-${params.orgId}`,
    body: {
      email: params.email,
      name: params.name,
      ...(params.country ? { address: { country: params.country } } : {}),
      metadata: {
        org_id: params.orgId,
        ...(params.vatId ? { vat_id: params.vatId } : {}),
      },
    },
  });
}

export async function createEuCheckoutSession(params: {
  customerId: string;
  orgId: string;
  plan: "team" | "business";
  interval: BillingInterval;
  quantity: number;
  successUrl: string;
  cancelUrl: string;
  priceId?: string | null;
  customerEmail?: string;
  isB2B?: boolean;
  vatId?: string;
  secretKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ id: string; url: string }> {
  const planDef = PLANS_EUR[params.plan];
  const unitAmount =
    params.interval === "year"
      ? (planDef.annualMonthlyEurCents ?? planDef.monthlyEurCents ?? 0) * 12
      : (planDef.monthlyEurCents ?? 0);

  const lineItem = params.priceId
    ? {
        price: params.priceId,
        quantity: params.quantity,
      }
    : {
        price_data: {
          currency: "eur",
          unit_amount: unitAmount,
          tax_behavior: "exclusive",
          recurring: { interval: params.interval },
          product_data: {
            name: `VeloCanvas ${planDef.name} (${params.interval === "year" ? "Annual" : "Monthly"})`,
          },
        },
        quantity: params.quantity,
      };

  return stripeRequest<{ id: string; url: string }>("/checkout/sessions", {
    method: "POST",
    secretKey: params.secretKey,
    fetchImpl: params.fetchImpl,
    body: {
      mode: "subscription",
      customer: params.customerId,
      customer_update: {
        address: "auto",
        name: "auto",
      },
      currency: "eur",
      automatic_tax: { enabled: true },
      tax_id_collection: { enabled: true },
      billing_address_collection: "required",
      payment_method_types: ["card", "sepa_debit", "bancontact", "ideal"],
      line_items: [lineItem],
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
      client_reference_id: params.orgId,
      subscription_data: {
        metadata: {
          org_id: params.orgId,
          plan: params.plan,
          interval: params.interval,
          is_b2b: params.isB2B ? "true" : "false",
          ...(params.vatId ? { vat_id: params.vatId } : {}),
        },
      },
      metadata: {
        org_id: params.orgId,
        plan: params.plan,
        interval: params.interval,
      },
    },
  });
}

export async function createBillingPortalSession(params: {
  customerId: string;
  returnUrl: string;
  secretKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ id: string; url: string }> {
  return stripeRequest<{ id: string; url: string }>("/billing_portal/sessions", {
    method: "POST",
    secretKey: params.secretKey,
    fetchImpl: params.fetchImpl,
    body: {
      customer: params.customerId,
      return_url: params.returnUrl,
    },
  });
}

export async function cancelStripeSubscriptionAtPeriodEnd(params: {
  subscriptionId: string;
  secretKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ id: string; status: string; cancel_at_period_end: boolean; current_period_end?: number }> {
  return stripeRequest(`/subscriptions/${encodeURIComponent(params.subscriptionId)}`, {
    method: "POST",
    secretKey: params.secretKey,
    fetchImpl: params.fetchImpl,
    body: {
      cancel_at_period_end: true,
    },
  });
}

export interface StripeWebhookVerificationResult {
  valid: boolean;
  timestamp?: number;
  error?: string;
}

/**
 * Constant-time verification of Stripe's `Stripe-Signature` HMAC-SHA256 webhook header.
 * Supports multiple `v1` signatures (for webhook secret rotation) and enforces replay tolerance.
 */
export function verifyStripeWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null,
  webhookSecret: string,
  toleranceSec = 300,
  nowSec = Math.floor(Date.now() / 1000)
): StripeWebhookVerificationResult {
  if (!webhookSecret) {
    return { valid: false, error: "Webhook signing secret is not configured" };
  }
  if (!signatureHeader || typeof signatureHeader !== "string") {
    return { valid: false, error: "Missing Stripe-Signature header" };
  }

  let timestamp: number | null = null;
  const v1Signatures: string[] = [];

  for (const part of signatureHeader.split(",")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key === "t" && /^\d+$/.test(val)) {
      timestamp = Number(val);
    } else if (key === "v1" && /^[0-9a-f]{64}$/i.test(val)) {
      v1Signatures.push(val.toLowerCase());
    }
  }

  if (timestamp === null || v1Signatures.length === 0) {
    return { valid: false, error: "Malformed Stripe-Signature header" };
  }

  if (toleranceSec > 0 && Math.abs(nowSec - timestamp) > toleranceSec) {
    return { valid: false, error: "Stripe webhook timestamp outside replay tolerance" };
  }

  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : rawBody;
  const signedPayload = `${timestamp}.${bodyStr}`;
  const expectedBuf = crypto
    .createHmac("sha256", webhookSecret)
    .update(signedPayload, "utf8")
    .digest();

  for (const candidateHex of v1Signatures) {
    const candidateBuf = Buffer.from(candidateHex, "hex");
    if (
      candidateBuf.byteLength === expectedBuf.byteLength &&
      crypto.timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return { valid: true, timestamp };
    }
  }

  return { valid: false, error: "Stripe webhook signature mismatch" };
}
