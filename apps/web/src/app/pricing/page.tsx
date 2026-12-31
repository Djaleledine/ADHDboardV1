"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Minus, Plus, X } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { formatCurrencyEUR } from "@/dataflow/errors";

interface OrgOption {
  id: string;
  name: string;
}

const PLAN_CARDS = [
  {
    id: "free",
    name: "Free",
    monthly: 0,
    annual: 0,
    subtitle: "For trying it with up to 3 people",
    features: [
      "Up to 3 people and 3 boards",
      "512 MB file storage",
      "Focus mode and offline app",
      "Private call prompter",
    ],
  },
  {
    id: "team",
    name: "Team",
    monthly: 12,
    annual: 10,
    highlighted: true,
    subtitle: "For teams working live together",
    features: [
      "Unlimited boards and 25 GB storage",
      "Phone as a second screen",
      "Private call prompter (no recording bot)",
      "Import from Miro, Excalidraw, or Markdown",
    ],
  },
  {
    id: "business",
    name: "Business",
    monthly: 22,
    annual: 19,
    subtitle: "For agencies and bigger teams",
    features: [
      "100 GB file storage and single sign-on",
      "EU-hosted AI options only",
      "Your own branding for client boards",
      "Guest links and watermarks",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    monthly: null,
    annual: null,
    subtitle: "Priced to fit your setup",
    features: [
      "Run it on your own servers",
      "Automatic user management",
      "Audit logs",
      "Invoice billing by bank transfer",
    ],
  },
] as const;

export default function PricingPage() {
  const [interval, setInterval] = useState<"month" | "year">("year");
  const [seats, setSeats] = useState(5);
  const [seatsDraft, setSeatsDraft] = useState("5");
  const [pendingPlan, setPendingPlan] = useState<"team" | "business" | null>(null);
  const [isB2B, setIsB2B] = useState(true);
  const [withdrawalWaiverAccepted, setWithdrawalWaiverAccepted] = useState(false);
  const [orgs, setOrgs] = useState<OrgOption[]>([]);
  const [orgsLoaded, setOrgsLoaded] = useState(false);
  const [selectedOrgId, setSelectedOrgId] = useState("");
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    if (typeof document === "undefined" || !document.cookie.includes("vc_logged_in=1")) {
      setOrgsLoaded(true);
      return;
    }
    fetch("/api/orgs")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { organizations?: OrgOption[] } | null) => {
        const list = data?.organizations ?? [];
        setOrgs(list);
        const first = list[0];
        if (first) setSelectedOrgId(first.id);
      })
      .catch(() => undefined)
      .finally(() => setOrgsLoaded(true));
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (pendingPlan && !dialog.open) {
      dialog.showModal();
    } else if (!pendingPlan && dialog.open) {
      dialog.close();
    }
  }, [pendingPlan]);

  function openCheckout(planId: "team" | "business") {
    setError(null);
    if (!orgsLoaded) {
      setError("Still loading your workspace. Please try again in a moment.");
      return;
    }
    if (!selectedOrgId) {
      window.location.href = `/signup?redirectTo=${encodeURIComponent("/pricing")}`;
      return;
    }
    setPendingPlan(planId);
  }

  async function handleConfirmCheckout() {
    if (!pendingPlan) return;
    setError(null);
    if (!isB2B && !withdrawalWaiverAccepted) {
      setError(
        "EU consumer orders require acknowledging the 14-day withdrawal waiver for immediate digital access."
      );
      return;
    }

    setLoadingPlan(pendingPlan);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgId: selectedOrgId,
          plan: pendingPlan,
          interval,
          quantity: seats,
          isB2B,
          withdrawalWaiverAccepted: !isB2B ? withdrawalWaiverAccepted : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; message?: string };
      if (!res.ok || !data.url) {
        setError(data.message || "Could not start checkout.");
        return;
      }
      window.location.href = data.url;
    } catch {
      setError("Network error while starting checkout.");
    } finally {
      setLoadingPlan(null);
    }
  }

  const updateSeats = (next: number) => {
    const clamped = Math.max(1, Math.min(1000, Math.round(next || 1)));
    setSeats(clamped);
    setSeatsDraft(String(clamped));
  };

  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text)" }}>
      <SiteHeader active="pricing" />

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 space-y-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2">
            <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
              Pay per person.
              <br />
              Cancel any time.
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Question 1: People */}
            <div
              className="inline-flex items-center gap-2 rounded-2xl border px-3 py-1.5"
              style={{
                backgroundColor: "var(--vc-surface)",
                borderColor: "var(--vc-border-strong)",
              }}
            >
              <span className="text-[14px] font-medium px-1" style={{ color: "var(--vc-text-muted)" }}>
                People
              </span>
              <button
                type="button"
                aria-label="Remove one person"
                onClick={() => updateSeats(seats - 1)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border hover:opacity-80"
                style={{ borderColor: "var(--vc-border)", backgroundColor: "var(--vc-surface-elevated)" }}
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={1000}
                value={seatsDraft}
                aria-label="Number of people"
                onChange={(e) => {
                  const raw = e.target.value;
                  setSeatsDraft(raw);
                  const parsed = Number(raw);
                  if (raw !== "" && Number.isFinite(parsed) && parsed >= 1) {
                    setSeats(Math.min(1000, Math.round(parsed)));
                  }
                }}
                onBlur={() => updateSeats(Number(seatsDraft) || seats)}
                className="w-16 bg-transparent text-center text-[16px] font-bold tabular-nums outline-none"
              />
              <button
                type="button"
                aria-label="Add one person"
                onClick={() => updateSeats(seats + 1)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border hover:opacity-80"
                style={{ borderColor: "var(--vc-border)", backgroundColor: "var(--vc-surface-elevated)" }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Question 2: Yearly or Monthly */}
            <div
              role="group"
              aria-label="Billing period"
              className="inline-flex items-center gap-1 rounded-2xl border p-1"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: "var(--vc-border-strong)",
              }}
            >
              <button
                type="button"
                aria-pressed={interval === "year"}
                onClick={() => setInterval("year")}
                className="min-h-[38px] rounded-xl px-3.5 text-[14px] font-semibold transition-colors"
                style={
                  interval === "year"
                    ? { backgroundColor: "var(--vc-surface)", color: "var(--vc-text)" }
                    : { color: "var(--vc-text-muted)" }
                }
              >
                Yearly, save 17%
              </button>
              <button
                type="button"
                aria-pressed={interval === "month"}
                onClick={() => setInterval("month")}
                className="min-h-[38px] rounded-xl px-3.5 text-[14px] font-semibold transition-colors"
                style={
                  interval === "month"
                    ? { backgroundColor: "var(--vc-surface)", color: "var(--vc-text)" }
                    : { color: "var(--vc-text-muted)" }
                }
              >
                Monthly
              </button>
            </div>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {PLAN_CARDS.map((plan) => {
            const unitPrice = interval === "year" ? plan.annual : plan.monthly;
            const monthlyTotal = unitPrice === null ? null : unitPrice * seats;
            const annualTotal = monthlyTotal === null ? null : monthlyTotal * 12;
            const freeUnavailable = plan.id === "free" && seats > 3;
            const isRecommended = "highlighted" in plan && plan.highlighted;

            return (
              <section
                key={plan.id}
                aria-label={`${plan.name} plan`}
                className={`flex flex-col rounded-2xl border p-6 transition-opacity ${
                  freeUnavailable ? "opacity-50" : ""
                }`}
                style={{
                  backgroundColor: isRecommended ? "color-mix(in srgb, var(--vc-accent) 6%, var(--vc-surface))" : "var(--vc-surface)",
                  borderColor: isRecommended ? "var(--vc-accent)" : "var(--vc-border-strong)",
                  borderWidth: isRecommended ? 2 : 1,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-bold">{plan.name}</h2>
                  {isRecommended && (
                    <span
                      className="rounded-full px-2.5 py-0.5 text-[13px] font-semibold"
                      style={{
                        backgroundColor: "var(--vc-accent)",
                        color: "var(--vc-accent-contrast)",
                      }}
                    >
                      Recommended
                    </span>
                  )}
                </div>

                <div className="mt-4 space-y-1.5">
                  {unitPrice === null ? (
                    <>
                      <div className="text-4xl font-extrabold">Custom</div>
                      <p className="text-[13px]" style={{ color: "var(--vc-text-muted)" }}>
                        {plan.subtitle}
                      </p>
                    </>
                  ) : unitPrice === 0 ? (
                    <>
                      <div className="text-4xl font-extrabold tabular-nums">€0</div>
                      <p className="text-[13px]" style={{ color: "var(--vc-text-muted)" }}>
                        {freeUnavailable
                          ? `Covers 3 people. You have ${seats}.`
                          : plan.subtitle}
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="text-4xl font-extrabold tabular-nums">
                        {formatCurrencyEUR(unitPrice)}
                      </div>
                      <p className="text-[13px] leading-snug" style={{ color: "var(--vc-text-muted)" }}>
                        per person a month ·{" "}
                        <strong style={{ color: "var(--vc-text)" }}>
                          {formatCurrencyEUR(monthlyTotal ?? 0)} a month for {seats}{" "}
                          {seats === 1 ? "person" : "people"}
                        </strong>
                        {interval === "year" ? `, billed ${formatCurrencyEUR(annualTotal ?? 0)} a year` : ""}
                      </p>
                    </>
                  )}
                </div>

                <div className="mt-5">
                  {plan.id === "free" ? (
                    <Link
                      href="/signup"
                      className="flex min-h-[44px] w-full items-center justify-center rounded-xl border px-4 text-[14px] font-semibold hover:bg-[var(--vc-surface-hover)]"
                      style={{ borderColor: "var(--vc-border-strong)", color: "var(--vc-text)" }}
                    >
                      Start free
                    </Link>
                  ) : plan.id === "enterprise" ? (
                    <a
                      href="mailto:sales@velocanvas.eu?subject=VeloCanvas%20Enterprise"
                      className="flex min-h-[44px] w-full items-center justify-center rounded-xl border px-4 text-[14px] font-semibold hover:bg-[var(--vc-surface-hover)]"
                      style={{ borderColor: "var(--vc-border-strong)", color: "var(--vc-text)" }}
                    >
                      Talk to us
                    </a>
                  ) : isRecommended ? (
                    <button
                      type="button"
                      disabled={loadingPlan !== null}
                      onClick={() => openCheckout(plan.id)}
                      className="min-h-[44px] w-full rounded-xl px-4 text-[14px] font-semibold disabled:opacity-60 transition-opacity hover:opacity-90"
                      style={{
                        backgroundColor: "var(--vc-accent)",
                        color: "var(--vc-accent-contrast)",
                      }}
                    >
                      {loadingPlan === plan.id ? "Opening checkout…" : `Choose ${plan.name}`}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={loadingPlan !== null}
                      onClick={() => openCheckout(plan.id)}
                      className="min-h-[44px] w-full rounded-xl border px-4 text-[14px] font-semibold disabled:opacity-60 hover:bg-[var(--vc-surface-hover)]"
                      style={{ borderColor: "var(--vc-border-strong)", color: "var(--vc-text)" }}
                    >
                      {loadingPlan === plan.id ? "Opening checkout…" : `Choose ${plan.name}`}
                    </button>
                  )}
                </div>

                <ul className="mt-6 flex-1 space-y-2.5 text-[14px]">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check
                        className="mt-1 h-4 w-4 shrink-0"
                        style={{ color: "var(--vc-success)" }}
                        aria-hidden="true"
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>

        {/* FAQ (payments/VAT moved out of the hero) */}
        <section className="mx-auto max-w-3xl space-y-3 border-t pt-8" style={{ borderColor: "var(--vc-border)" }}>
          <h2 className="text-xl font-bold">Questions</h2>
          <details className="rounded-2xl border p-4" style={{ borderColor: "var(--vc-border)", backgroundColor: "var(--vc-surface)" }}>
            <summary className="cursor-pointer font-semibold text-[15px]">How can I pay?</summary>
            <p className="mt-2 text-[14px] leading-relaxed" style={{ color: "var(--vc-text-muted)" }}>
              Card, SEPA Direct Debit, Bancontact, or iDEAL through Stripe Europe. Country and VAT
              number are entered safely at checkout, with automatic VAT invoices for businesses.
            </p>
          </details>
          <details className="rounded-2xl border p-4" style={{ borderColor: "var(--vc-border)", backgroundColor: "var(--vc-surface)" }}>
            <summary className="cursor-pointer font-semibold text-[15px]">Can I cancel anytime?</summary>
            <p className="mt-2 text-[14px] leading-relaxed" style={{ color: "var(--vc-text-muted)" }}>
              Yes. Cancel from Billing settings in 3 clicks — access stays open until the end of your
              current period.
            </p>
          </details>
        </section>
      </main>

      {/* Pre-checkout confirmation modal (preserves legally required EU B2C withdrawal waiver) */}
      <dialog
        ref={dialogRef}
        aria-labelledby="checkout-confirm-title"
        onCancel={(e) => {
          e.preventDefault();
          setPendingPlan(null);
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border p-0 backdrop:bg-slate-950/60"
        style={{
          backgroundColor: "var(--vc-surface)",
          borderColor: "var(--vc-border-strong)",
          color: "var(--vc-text)",
        }}
      >
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 id="checkout-confirm-title" className="text-lg font-bold">
              Confirm your {pendingPlan === "business" ? "Business" : "Team"} plan
            </h2>
            <button
              type="button"
              onClick={() => setPendingPlan(null)}
              aria-label="Close"
              className="p-1.5 rounded-lg hover:bg-[var(--vc-surface-hover)]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div
            role="group"
            aria-label="Billing type"
            className="grid grid-cols-2 gap-1 rounded-xl border p-1"
            style={{ backgroundColor: "var(--vc-surface-elevated)", borderColor: "var(--vc-border)" }}
          >
            <button
              type="button"
              aria-pressed={isB2B}
              onClick={() => setIsB2B(true)}
              className="min-h-[40px] rounded-lg text-[14px] font-semibold"
              style={
                isB2B
                  ? { backgroundColor: "var(--vc-surface)", color: "var(--vc-text)" }
                  : { color: "var(--vc-text-muted)" }
              }
            >
              Without VAT (company)
            </button>
            <button
              type="button"
              aria-pressed={!isB2B}
              onClick={() => setIsB2B(false)}
              className="min-h-[40px] rounded-lg text-[14px] font-semibold"
              style={
                !isB2B
                  ? { backgroundColor: "var(--vc-surface)", color: "var(--vc-text)" }
                  : { color: "var(--vc-text-muted)" }
              }
            >
              With VAT (personal)
            </button>
          </div>

          {orgs.length > 1 && (
            <label className="block space-y-1 text-[14px]">
              <span className="font-medium">Workspace</span>
              <select
                value={selectedOrgId}
                onChange={(e) => setSelectedOrgId(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 min-h-[44px]"
                style={{
                  backgroundColor: "var(--vc-surface-elevated)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text)",
                }}
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {!isB2B && (
            <label className="flex items-start gap-2.5 text-[13px] leading-snug">
              <input
                type="checkbox"
                checked={withdrawalWaiverAccepted}
                onChange={(e) => setWithdrawalWaiverAccepted(e.target.checked)}
                className="mt-1 h-4 w-4"
                style={{ accentColor: "var(--vc-accent)" }}
              />
              <span>
                I request immediate digital access and acknowledge the EU 14-day withdrawal right
                ends once access starts.
              </span>
            </label>
          )}

          <p className="text-[13px]" style={{ color: "var(--vc-text-muted)" }}>
            You&apos;ll enter your country, payment method, and optional VAT number on the next
            screen (Stripe Europe).
          </p>

          {error && (
            <div
              role="alert"
              className="rounded-xl border px-3 py-2 text-[13px]"
              style={{ borderColor: "var(--vc-danger)", color: "var(--vc-danger)" }}
            >
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={loadingPlan !== null}
            onClick={() => void handleConfirmCheckout()}
            className="w-full min-h-[44px] rounded-xl text-[14px] font-semibold disabled:opacity-60"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            {loadingPlan ? "Opening checkout…" : "Continue to payment"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
