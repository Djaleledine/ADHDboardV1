"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CreditCard, ExternalLink } from "lucide-react";

interface OrgRow {
  id: string;
  name: string;
  plan: string;
}

export default function SettingsBillingPage() {
  const [orgs, setOrgs] = useState<OrgRow[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState("");
  const [cancelStep, setCancelStep] = useState<"idle" | "confirm" | "done">("idle");
  const [cancelReason, setCancelReason] = useState("");
  const [cancelResult, setCancelResult] = useState<{
    message: string;
    currentPeriodEnd?: string | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/orgs")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { organizations?: OrgRow[] } | null) => {
        const list = data?.organizations ?? [];
        setOrgs(list);
        const first = list[0];
        if (first) setSelectedOrgId(first.id);
      })
      .catch(() => undefined);
  }, []);

  const currentOrg = orgs.find((o) => o.id === selectedOrgId);

  async function openPortal() {
    if (!selectedOrgId) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/billing/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgId: selectedOrgId }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; message?: string };
      if (!res.ok || !data.url) {
        setError(data.message || "Stripe billing portal is unavailable for this organization yet.");
        return;
      }
      window.location.href = data.url;
    } catch {
      setError("Network error opening billing portal.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmCancellation() {
    if (!selectedOrgId) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/billing/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orgId: selectedOrgId, reason: cancelReason || undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        currentPeriodEnd?: string | null;
      };
      if (!res.ok) {
        setError(data.message || "Could not cancel subscription.");
        return;
      }
      setCancelResult({
        message:
          data.message ||
          "Your subscription will cancel at the end of the current billing period.",
        currentPeriodEnd: data.currentPeriodEnd,
      });
      setCancelStep("done");
    } catch {
      setError("Network error while canceling subscription.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {error && (
        <div role="alert" className="rounded-xl border px-4 py-3 text-sm" style={{ borderColor: "var(--vc-danger)" }}>
          {error}
        </div>
      )}

      <section
        className="rounded-2xl border p-6"
        style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" style={{ color: "var(--vc-accent)" }} aria-hidden="true" />
            <h2 className="text-lg font-bold">Current Plan &amp; EU VAT Invoices</h2>
          </div>
          {orgs.length > 1 && (
            <select
              aria-label="Organization"
              value={selectedOrgId}
              onChange={(e) => setSelectedOrgId(e.target.value)}
              className="rounded-lg border px-3 py-1.5 text-xs"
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
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4" style={{ borderColor: "var(--vc-border)", backgroundColor: "var(--vc-surface-elevated)" }}>
          <div>
            <p className="text-xs" style={{ color: "var(--vc-text-muted)" }}>Active plan</p>
            <p className="mt-0.5 text-xl font-bold capitalize">
              {currentOrg?.plan ?? "free"} (EUR)
            </p>
            <p className="mt-1 text-xs" style={{ color: "var(--vc-text-muted)" }}>
              EU VAT invoices (including business reverse charge) are managed in Stripe Payments Europe (Dublin).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/pricing"
              className="inline-flex min-h-[40px] items-center rounded-lg px-4 text-xs font-semibold"
              style={{
                backgroundColor: "var(--vc-accent)",
                color: "var(--vc-accent-contrast)",
              }}
            >
              Change plan
            </Link>
            <button
              type="button"
              disabled={busy || !selectedOrgId}
              onClick={() => void openPortal()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium disabled:opacity-50"
              style={{ borderColor: "var(--vc-border-strong)" }}
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Payment methods &amp; invoices
            </button>
          </div>
        </div>
      </section>

      <section
        className="rounded-2xl border p-6"
        style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}
      >
        <h2 className="text-lg font-bold">Cancel Subscription (EU 3-Click Guarantee)</h2>
        <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--vc-text-muted)" }}>
          Per French Loi Pouvoir d&apos;Achat and German § 312k BGB, you can cancel anytime directly
          here in ≤ 3 clicks. You retain full paid access until the end of your billing period.
        </p>

        {cancelStep === "done" && cancelResult ? (
          <div
            role="status"
            aria-live="polite"
            className="mt-4 rounded-xl border p-4 text-sm"
            style={{ borderColor: "var(--vc-success)" }}
          >
            <p className="font-semibold">{cancelResult.message}</p>
            {cancelResult.currentPeriodEnd && (
              <p className="mt-1 text-xs" style={{ color: "var(--vc-text-muted)" }}>
                Access remains active until{" "}
                {new Date(cancelResult.currentPeriodEnd).toLocaleString()}.
              </p>
            )}
          </div>
        ) : cancelStep === "confirm" ? (
          <div
            role="dialog"
            aria-label="Confirm subscription cancellation"
            className="mt-4 space-y-3 rounded-xl border p-4"
            style={{
              borderColor: "var(--vc-warning)",
              backgroundColor: "var(--vc-surface-elevated)",
            }}
          >
            <div className="flex items-start gap-2 text-sm font-semibold">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "var(--vc-warning)" }} aria-hidden="true" />
              <span>Cancel at the end of your current billing period?</span>
            </div>
            <label className="block text-xs">
              <span className="mb-1 block" style={{ color: "var(--vc-text-muted)" }}>
                Optional reason (not required)
              </span>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--vc-surface)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text)",
                }}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void confirmCancellation()}
                className="min-h-[40px] rounded-lg px-4 text-xs font-semibold disabled:opacity-60"
                style={{ backgroundColor: "var(--vc-danger)", color: "#ffffff" }}
              >
                {busy ? "Canceling…" : "Confirm cancellation"}
              </button>
              <button
                type="button"
                onClick={() => setCancelStep("idle")}
                className="min-h-[40px] rounded-lg border px-4 text-xs font-medium"
                style={{ borderColor: "var(--vc-border)" }}
              >
                Keep subscription
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <button
              type="button"
              onClick={() => setCancelStep("confirm")}
              className="min-h-[42px] rounded-lg border px-4 text-xs font-semibold transition hover:opacity-90"
              style={{
                borderColor: "var(--vc-danger)",
                color: "var(--vc-danger)",
              }}
            >
              Cancel Subscription
            </button>
          </div>
        )}
      </section>
    </>
  );
}
