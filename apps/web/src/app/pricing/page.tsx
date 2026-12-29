"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Check, ShieldCheck } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AccountMenuButton } from "@/components/auth/AccountMenuButton";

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
    subtitle: "Personal & tiny EU squads",
    features: [
      "3 seats · 3 active boards",
      "512 MB EU S3/R2 storage",
      "Rust/WASM 60 FPS canvas & Focus Mode",
      "Offline-ready Mobile PWA",
    ],
  },
  {
    id: "team",
    name: "Team",
    monthly: 12,
    annual: 10,
    highlighted: true,
    subtitle: "Fast-moving collaborative teams",
    features: [
      "Unlimited boards · 25 GB EU storage",
      "Mobile PWA Companion & 2nd-screen Cue HUD",
      "Live Call Cue Deck (zero recording bot)",
      "Miro, Excalidraw, Mermaid & Markdown importers",
    ],
  },
  {
    id: "business",
    name: "Business",
    monthly: 22,
    annual: 19,
    subtitle: "Agencies & compliance-driven orgs",
    features: [
      "100 GB EU storage · SSO / SAML",
      "EU AI Only enforcement (Mistral / Ollama)",
      "Agency White-Label & Client Sign-Off stamps",
      "Guest Email OTP & DLP diagonal watermarks",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    monthly: null,
    annual: null,
    subtitle: "Air-gapped & regulated European orgs",
    features: [
      "Self-hosted air-gapped ee/ container",
      "SCIM 2.0 provisioning & SIEM audit streams",
      "Custom DPA, SLA & dedicated EU engineer",
      "Annual invoicing via SEPA wire / PO",
    ],
  },
] as const;

export default function PricingPage() {
  const [interval, setInterval] = useState<"month" | "year">("year");
  const [isB2B, setIsB2B] = useState(true);
  const [vatId, setVatId] = useState("");
  const [billingCountry, setBillingCountry] = useState("FR");
  const [seats, setSeats] = useState(5);
  const [withdrawalWaiverAccepted, setWithdrawalWaiverAccepted] = useState(false);
  const [orgs, setOrgs] = useState<OrgOption[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState("");
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof document === "undefined" || !document.cookie.includes("vc_logged_in=1")) {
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
      .catch(() => undefined);
  }, []);

  async function handleCheckout(planId: "team" | "business") {
    setError(null);
    if (!selectedOrgId) {
      window.location.href = `/signup?redirectTo=${encodeURIComponent("/pricing")}`;
      return;
    }
    if (!isB2B && !withdrawalWaiverAccepted) {
      setError(
        "EU consumer orders require acknowledging the 14-day withdrawal waiver for immediate digital access."
      );
      return;
    }

    setLoadingPlan(planId);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgId: selectedOrgId,
          plan: planId,
          interval,
          quantity: seats,
          isB2B,
          vatId: isB2B && vatId.trim() ? vatId.trim() : undefined,
          billingCountry,
          withdrawalWaiverAccepted: !isB2B ? withdrawalWaiverAccepted : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; message?: string };
      if (!res.ok || !data.url) {
        setError(data.message || "Could not start Stripe EU Checkout.");
        return;
      }
      window.location.href = data.url;
    } catch {
      setError("Network error while starting checkout.");
    } finally {
      setLoadingPlan(null);
    }
  }

  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text)" }}>
      <header className="border-b" style={{ borderColor: "var(--vc-border)" }}>
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="font-bold tracking-tight">
            VeloCanvas
          </Link>
          <div className="flex items-center gap-3 text-xs font-medium">
            <Link href="/trust" style={{ color: "var(--vc-text-muted)" }}>
              EU Trust Center
            </Link>
            <Link href="/dashboard" style={{ color: "var(--vc-text-muted)" }}>
              Dashboard
            </Link>
            <ThemeToggle />
            <AccountMenuButton compact />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="text-center">
          <p
            className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
            style={{
              borderColor: "var(--vc-border-strong)",
              color: "var(--vc-success)",
            }}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            EU VAT OSS &amp; VIES Reverse Charge · SEPA / Bancontact / iDEAL / 3DS2
          </p>
          <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            Simple European Pricing (EUR)
          </h1>
          <p className="mx-auto mt-2 max-w-2xl text-sm" style={{ color: "var(--vc-text-muted)" }}>
            One Spatial OS instead of seven US SaaS tabs. Cancel in 3 clicks anytime — access
            continues through your billing period.
          </p>
        </div>

        <div
          className="mx-auto mt-8 max-w-3xl rounded-2xl border p-4 sm:p-5"
          style={{
            backgroundColor: "var(--vc-surface)",
            borderColor: "var(--vc-border)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex rounded-lg border p-1 text-xs font-medium" style={{ borderColor: "var(--vc-border)" }}>
              <button
                type="button"
                onClick={() => setInterval("month")}
                className="rounded-md px-3 py-1.5"
                style={
                  interval === "month"
                    ? { backgroundColor: "var(--vc-accent)", color: "var(--vc-accent-contrast)" }
                    : { color: "var(--vc-text-muted)" }
                }
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setInterval("year")}
                className="rounded-md px-3 py-1.5"
                style={
                  interval === "year"
                    ? { backgroundColor: "var(--vc-accent)", color: "var(--vc-accent-contrast)" }
                    : { color: "var(--vc-text-muted)" }
                }
              >
                Annual (Save 17%)
              </button>
            </div>

            <div className="inline-flex rounded-lg border p-1 text-xs font-medium" style={{ borderColor: "var(--vc-border)" }}>
              <button
                type="button"
                onClick={() => setIsB2B(false)}
                className="rounded-md px-3 py-1.5"
                style={
                  !isB2B
                    ? { backgroundColor: "var(--vc-accent)", color: "var(--vc-accent-contrast)" }
                    : { color: "var(--vc-text-muted)" }
                }
              >
                Personal (TTC)
              </button>
              <button
                type="button"
                onClick={() => setIsB2B(true)}
                className="rounded-md px-3 py-1.5"
                style={
                  isB2B
                    ? { backgroundColor: "var(--vc-accent)", color: "var(--vc-accent-contrast)" }
                    : { color: "var(--vc-text-muted)" }
                }
              >
                Business (HT / VIES)
              </button>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="text-xs">
              <span className="mb-1 block font-medium">Seats</span>
              <input
                type="number"
                min={1}
                max={1000}
                value={seats}
                onChange={(e) => setSeats(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded-lg border px-3 py-2 text-sm"
                style={{
                  backgroundColor: "var(--vc-surface-elevated)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text)",
                }}
              />
            </label>
            <label className="text-xs">
              <span className="mb-1 block font-medium">Billing country</span>
              <select
                value={billingCountry}
                onChange={(e) => setBillingCountry(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm"
                style={{
                  backgroundColor: "var(--vc-surface-elevated)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text)",
                }}
              >
                {["FR", "DE", "NL", "BE", "ES", "IT", "PT", "AT", "IE", "PL", "SE", "DK", "FI", "LU"].map(
                  (cc) => (
                    <option key={cc} value={cc}>
                      {cc}
                    </option>
                  )
                )}
              </select>
            </label>
            {isB2B ? (
              <label className="text-xs">
                <span className="mb-1 block font-medium">EU VAT ID (VIES checked)</span>
                <input
                  type="text"
                  placeholder="DE123456789"
                  value={vatId}
                  onChange={(e) => setVatId(e.target.value.toUpperCase())}
                  className="w-full rounded-lg border px-3 py-2 text-sm uppercase"
                  style={{
                    backgroundColor: "var(--vc-surface-elevated)",
                    borderColor: "var(--vc-border)",
                    color: "var(--vc-text)",
                  }}
                />
              </label>
            ) : (
              orgs.length > 0 && (
                <label className="text-xs">
                  <span className="mb-1 block font-medium">Organization</span>
                  <select
                    value={selectedOrgId}
                    onChange={(e) => setSelectedOrgId(e.target.value)}
                    className="w-full rounded-lg border px-3 py-2 text-sm"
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
              )
            )}
          </div>

          {!isB2B && (
            <label className="mt-4 flex items-start gap-2.5 text-xs">
              <input
                type="checkbox"
                checked={withdrawalWaiverAccepted}
                onChange={(e) => setWithdrawalWaiverAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded"
              />
              <span style={{ color: "var(--vc-text-muted)" }}>
                I request immediate digital access and waive my 14-day EU consumer right of
                withdrawal (Consumer Rights Directive Art. 16(m)).
              </span>
            </label>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border px-3 py-2 text-xs"
              style={{ borderColor: "var(--vc-danger)" }}
            >
              {error}
            </div>
          )}
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {PLAN_CARDS.map((plan) => {
            const price = interval === "year" ? plan.annual : plan.monthly;
            return (
              <section
                key={plan.id}
                aria-label={`${plan.name} plan`}
                className="flex flex-col rounded-2xl border p-6"
                style={{
                  backgroundColor: "var(--vc-surface)",
                  borderColor: "highlighted" in plan ? "var(--vc-accent)" : "var(--vc-border)",
                }}
              >
                <h2 className="text-lg font-bold">{plan.name}</h2>
                <p className="mt-1 text-xs" style={{ color: "var(--vc-text-muted)" }}>
                  {plan.subtitle}
                </p>
                <div className="mt-4">
                  {price === null ? (
                    <span className="text-3xl font-bold">Custom</span>
                  ) : (
                    <>
                      <span className="text-3xl font-bold">€{price}</span>
                      <span className="ml-1 text-xs" style={{ color: "var(--vc-text-muted)" }}>
                        / seat / mo {isB2B ? "HT" : "TTC"}
                      </span>
                    </>
                  )}
                </div>

                <ul className="mt-5 flex-1 space-y-2.5 text-xs">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: "var(--vc-success)" }} aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-6">
                  {plan.id === "free" ? (
                    <Link
                      href="/signup"
                      className="flex min-h-[44px] w-full items-center justify-center rounded-lg border px-4 text-xs font-semibold"
                      style={{ borderColor: "var(--vc-border-strong)" }}
                    >
                      Start free
                    </Link>
                  ) : plan.id === "enterprise" ? (
                    <Link
                      href="/trust"
                      className="flex min-h-[44px] w-full items-center justify-center rounded-lg border px-4 text-xs font-semibold"
                      style={{ borderColor: "var(--vc-border-strong)" }}
                    >
                      View Trust Center
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled={loadingPlan !== null}
                      onClick={() => void handleCheckout(plan.id)}
                      className="min-h-[44px] w-full rounded-lg px-4 text-xs font-semibold disabled:opacity-60"
                      style={{
                        backgroundColor: "var(--vc-accent)",
                        color: "var(--vc-accent-contrast)",
                      }}
                    >
                      {loadingPlan === plan.id ? "Redirecting…" : `Choose ${plan.name}`}
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </main>
    </div>
  );
}
