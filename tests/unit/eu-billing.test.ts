import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import type { PgQueryRunner } from "../../apps/web/src/lib/auth/magic-link";
import {
  assertOrgEntitlement,
  EntitlementError,
  getOrgEntitlementState,
} from "../../apps/web/src/lib/billing/entitlements";
import {
  encodeStripeForm,
  PLANS_EUR,
  verifyStripeWebhookSignature,
} from "../../apps/web/src/lib/billing/stripe";
import {
  clearVatValidationCache,
  getDomesticVatRate,
  isEuMemberCountry,
  parseEuVatId,
  validateEuVatId,
} from "../../apps/web/src/lib/billing/vat";

describe("Task 6 EU billing: VAT syntax & VIES reverse charge", () => {
  it("parses strict per-country EU VAT formats and domestic rates (DE/FR/ES/NL/EL)", () => {
    expect(parseEuVatId("DE123456789")?.countryCode).toBe("DE");
    expect(parseEuVatId("FR XX 123456789")?.normalized).toBe("FRXX123456789");
    expect(parseEuVatId("ESB12345678")?.countryCode).toBe("ES");
    expect(parseEuVatId("NL123456789B01")?.countryCode).toBe("NL");
    expect(parseEuVatId("GR123456789")?.countryCode).toBe("EL");

    expect(parseEuVatId("US123456789")).toBeNull();
    expect(parseEuVatId("DE1234")).toBeNull();
    expect(parseEuVatId("NL123456789")).toBeNull();

    expect(isEuMemberCountry("FR")).toBe(true);
    expect(isEuMemberCountry("DE")).toBe(true);
    expect(isEuMemberCountry("US")).toBe(false);
    expect(getDomesticVatRate("FR")).toBe(20);
    expect(getDomesticVatRate("DE")).toBe(19);
    expect(getDomesticVatRate("ES")).toBe(21);
    expect(getDomesticVatRate("NL")).toBe(21);
  });

  it("never silently grants 0% VAT on invalid format, VIES rejection, or upstream timeout", async () => {
    clearVatValidationCache();

    const invalidFmt = await validateEuVatId("BAD-VAT", { sellerCountry: "FR", skipCache: true });
    expect(invalidFmt.valid).toBe(false);
    expect(invalidFmt.status).toBe("invalid_format");
    expect(invalidFmt.reverseChargeEligible).toBe(false);
    expect(invalidFmt.vatRatePercent).toBe(20);

    const invalidVies = await validateEuVatId("DE123456789", {
      sellerCountry: "FR",
      skipCache: true,
      fetchImpl: async () => new Response(JSON.stringify({ valid: false }), { status: 200 }),
    });
    expect(invalidVies.valid).toBe(false);
    expect(invalidVies.status).toBe("invalid_vies");
    expect(invalidVies.reverseChargeEligible).toBe(false);
    expect(invalidVies.vatRatePercent).toBe(19);

    const unavailable = await validateEuVatId("ESB12345678", {
      sellerCountry: "FR",
      skipCache: true,
      fetchImpl: async () => {
        throw new Error("VIES network timeout");
      },
    });
    expect(unavailable.valid).toBe(false);
    expect(unavailable.status).toBe("vies_unavailable");
    expect(unavailable.reverseChargeEligible).toBe(false);
    expect(unavailable.vatRatePercent).toBe(21);
  });

  it("applies 0% reverse charge for cross-border valid EU VAT and domestic rate for same-country buyer", async () => {
    clearVatValidationCache();

    const deBuyer = await validateEuVatId("DE123456789", {
      sellerCountry: "FR",
      skipCache: true,
      fetchImpl: async () =>
        new Response(JSON.stringify({ valid: true, name: "Berlin GmbH" }), { status: 200 }),
    });
    expect(deBuyer.valid).toBe(true);
    expect(deBuyer.reverseChargeEligible).toBe(true);
    expect(deBuyer.vatRatePercent).toBe(0);
    expect(deBuyer.traderName).toBe("Berlin GmbH");

    const nlBuyer = await validateEuVatId("NL123456789B01", {
      sellerCountry: "FR",
      skipCache: true,
      fetchImpl: async () =>
        new Response(JSON.stringify({ valid: true, name: "Amsterdam BV" }), { status: 200 }),
    });
    expect(nlBuyer.reverseChargeEligible).toBe(true);
    expect(nlBuyer.vatRatePercent).toBe(0);

    const frDomestic = await validateEuVatId("FR12345678901", {
      sellerCountry: "FR",
      skipCache: true,
      fetchImpl: async () =>
        new Response(JSON.stringify({ valid: true, name: "Paris SAS" }), { status: 200 }),
    });
    expect(frDomestic.valid).toBe(true);
    expect(frDomestic.reverseChargeEligible).toBe(false);
    expect(frDomestic.vatRatePercent).toBe(20);
  });
});

describe("Task 6 EU billing: Stripe catalog & webhook HMAC-SHA256 verification", () => {
  it("defines EUR plan tiers and encodes nested Stripe form parameters", () => {
    expect(PLANS_EUR.free.monthlyEurCents).toBe(0);
    expect(PLANS_EUR.free.boardLimit).toBe(3);
    expect(PLANS_EUR.team.monthlyEurCents).toBe(1200);
    expect(PLANS_EUR.team.annualMonthlyEurCents).toBe(1000);
    expect(PLANS_EUR.business.monthlyEurCents).toBe(2200);
    expect(PLANS_EUR.business.dlpWatermarksEnabled).toBe(true);

    const form = encodeStripeForm({
      currency: "eur",
      automatic_tax: { enabled: true },
      payment_method_types: ["card", "sepa_debit", "bancontact", "ideal"],
    });
    expect(form.get("currency")).toBe("eur");
    expect(form.get("automatic_tax[enabled]")).toBe("true");
    expect(form.get("payment_method_types[1]")).toBe("sepa_debit");
    expect(form.get("payment_method_types[3]")).toBe("ideal");
  });

  it("verifies valid/rotated Stripe-Signature headers and rejects tampering or replay", () => {
    const rawBody = JSON.stringify({ id: "evt_eu_1", type: "invoice.paid" });
    const secret = "whsec_eu_test_secret";
    const ts = 1_750_000_000;
    const goodSig = crypto.createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex");
    const rotatedHeader = `t=${ts},v1=${"a".repeat(64)},v1=${goodSig}`;

    expect(verifyStripeWebhookSignature(rawBody, rotatedHeader, secret, 300, ts + 45).valid).toBe(
      true
    );
    expect(
      verifyStripeWebhookSignature(rawBody + " ", `t=${ts},v1=${goodSig}`, secret, 300, ts + 10)
        .valid
    ).toBe(false);
    expect(
      verifyStripeWebhookSignature(rawBody, `t=${ts},v1=${goodSig}`, secret, 300, ts + 301).valid
    ).toBe(false);
    expect(verifyStripeWebhookSignature(rawBody, null, secret, 300, ts).valid).toBe(false);
  });
});

describe("Task 6 EU billing: entitlements & expired-subscription fallback", () => {
  function makeMockPool(opts: {
    plan: string;
    seatLimit: number;
    storageLimit: number;
    subPlan: string | null;
    subStatus: string | null;
    cancelAtPeriodEnd: boolean;
    currentPeriodEnd: string | null;
    seats: number;
    boards: number;
    storageBytes: number;
  }): PgQueryRunner {
    return {
      async query<R = Record<string, unknown>>(sql: string) {
        if (sql.includes("FROM organizations")) {
          return {
            rows: [
              {
                id: "org-test",
                plan: opts.plan,
                seat_limit: opts.seatLimit,
                storage_limit_bytes: opts.storageLimit,
                sub_plan: opts.subPlan,
                sub_status: opts.subStatus,
                cancel_at_period_end: opts.cancelAtPeriodEnd,
                current_period_end: opts.currentPeriodEnd,
              },
            ] as unknown as R[],
          };
        }
        if (sql.includes("FROM org_memberships")) return { rows: [{ cnt: opts.seats }] as unknown as R[] };
        if (sql.includes("FROM boards")) return { rows: [{ cnt: opts.boards }] as unknown as R[] };
        return { rows: [{ total: opts.storageBytes }] as unknown as R[] };
      },
    };
  }

  it("enforces Free org board/seat/storage limits with HTTP 402 payment_required", async () => {
    const freePool = makeMockPool({
      plan: "free",
      seatLimit: 3,
      storageLimit: 512 * 1024 * 1024,
      subPlan: null,
      subStatus: null,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: null,
      seats: 3,
      boards: 3,
      storageBytes: 512 * 1024 * 1024 - 10,
    });

    await expect(assertOrgEntitlement(freePool, "org-test", "board:create")).rejects.toBeInstanceOf(
      EntitlementError
    );
    await expect(assertOrgEntitlement(freePool, "org-test", "board:create")).rejects.toMatchObject({
      status: 402,
      code: "payment_required",
    });
    await expect(assertOrgEntitlement(freePool, "org-test", "member:invite")).rejects.toMatchObject({
      status: 402,
      code: "payment_required",
    });
    await expect(
      assertOrgEntitlement(freePool, "org-test", "storage:upload", 100)
    ).rejects.toMatchObject({
      status: 402,
      code: "payment_required",
    });
    await expect(
      assertOrgEntitlement(freePool, "org-test", "feature:dlp_watermark")
    ).rejects.toMatchObject({
      status: 402,
      code: "payment_required",
    });
  });

  it("keeps Team active before period end when canceled, then downgrades cleanly to Free after expiry", async () => {
    const activeCanceled = makeMockPool({
      plan: "team",
      seatLimit: 250,
      storageLimit: 25 * 1024 * 1024 * 1024,
      subPlan: "team",
      subStatus: "active",
      cancelAtPeriodEnd: true,
      currentPeriodEnd: new Date(Date.now() + 86_400_000).toISOString(),
      seats: 10,
      boards: 20,
      storageBytes: 1_000_000,
    });
    const stillActive = await getOrgEntitlementState(activeCanceled, "org-test");
    expect(stillActive.plan).toBe("team");
    expect(stillActive.cancelAtPeriodEnd).toBe(true);

    const expiredCanceled = makeMockPool({
      plan: "team",
      seatLimit: 250,
      storageLimit: 25 * 1024 * 1024 * 1024,
      subPlan: "team",
      subStatus: "active",
      cancelAtPeriodEnd: true,
      currentPeriodEnd: new Date(Date.now() - 60_000).toISOString(),
      seats: 1,
      boards: 3,
      storageBytes: 0,
    });
    const downgraded = await getOrgEntitlementState(expiredCanceled, "org-test");
    expect(downgraded.plan).toBe("free");
    await expect(
      assertOrgEntitlement(expiredCanceled, "org-test", "board:create")
    ).rejects.toBeInstanceOf(EntitlementError);
    await expect(
      assertOrgEntitlement(expiredCanceled, "org-test", "board:create")
    ).rejects.toMatchObject({
      status: 402,
      plan: "free",
    });
  });
});
