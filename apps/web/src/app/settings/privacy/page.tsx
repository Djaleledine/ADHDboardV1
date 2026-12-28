"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Download, Shield, Trash2 } from "lucide-react";

interface ConsentState {
  granted: boolean;
  policyVersion: string;
  updatedAt: string;
}

interface BlockingOrg {
  orgId: string;
  orgName: string;
  memberCount: number;
}

const CONSENT_ITEMS = [
  {
    purpose: "ai_processing",
    title: "Optional EU AI Processing (Mistral AI Paris / Ollama)",
    desc: "Required before AI Cue Deck synthesis sends text to cloud LLM endpoints. EU AI Act Art. 50 compliant; zero emotion recognition.",
  },
  {
    purpose: "analytics",
    title: "First-party EU diagnostics",
    desc: "Optional aggregate performance metrics with zero third-party ad trackers.",
  },
  {
    purpose: "marketing",
    title: "Product updates & EU release notes",
    desc: "Optional email announcements sent via Brevo EU (Paris).",
  },
] as const;

export default function SettingsPrivacyPage() {
  const router = useRouter();
  const [consents, setConsents] = useState<Record<string, ConsentState>>({});
  const [confirmEmail, setConfirmEmail] = useState("");
  const [blockingOrgs, setBlockingOrgs] = useState<BlockingOrg[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadConsents = useCallback(async () => {
    const res = await fetch("/api/privacy/consent");
    if (res.ok) {
      const data = (await res.json()) as { latest?: Record<string, ConsentState> };
      setConsents(data.latest ?? {});
    }
  }, []);

  useEffect(() => {
    void loadConsents();
  }, [loadConsents]);

  async function toggleConsent(purpose: string, nextGranted: boolean) {
    setError(null);
    setStatus(null);
    const res = await fetch("/api/privacy/consent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ purpose, granted: nextGranted, policyVersion: "1.0" }),
    });
    if (!res.ok) {
      setError("Could not update consent preference.");
      return;
    }
    setStatus(`Updated consent for ${purpose}.`);
    await loadConsents();
  }

  async function handleExport() {
    setError(null);
    setStatus(null);
    setBusy(true);
    try {
      const res = await fetch("/api/privacy/export", { method: "GET" });
      if (!res.ok) {
        setError("Could not generate GDPR data export.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `velocanvas-gdpr-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatus("Your GDPR Art. 15/20 JSON export has been downloaded.");
    } catch {
      setError("Network error while exporting data.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatus(null);
    setBlockingOrgs([]);
    setBusy(true);
    try {
      const res = await fetch("/api/privacy/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmEmail }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
        blockingOrgs?: BlockingOrg[];
      };
      if (res.status === 409 && data.error === "ownership_transfer_required") {
        setBlockingOrgs(data.blockingOrgs ?? []);
        setError(
          data.message ||
            "Transfer ownership of shared organizations before deleting your account."
        );
        return;
      }
      if (!res.ok) {
        setError(data.message || "Account erasure could not be completed.");
        return;
      }
      router.push("/login?erased=1");
      router.refresh();
    } catch {
      setError("Network error while deleting account.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {error && (
        <div role="alert" className="rounded-xl border px-4 py-3 text-sm" style={{ borderColor: "var(--vc-danger)" }}>
          <p className="font-medium">{error}</p>
          {blockingOrgs.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-xs">
              {blockingOrgs.map((org) => (
                <li key={org.orgId}>
                  {org.orgName} ({org.memberCount} members) — assign another owner first.
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {status && (
        <div role="status" aria-live="polite" className="rounded-xl border px-4 py-3 text-sm" style={{ borderColor: "var(--vc-success)" }}>
          {status}
        </div>
      )}

      <section
        className="rounded-2xl border p-6"
        style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <Shield className="h-5 w-5" style={{ color: "var(--vc-accent)" }} aria-hidden="true" />
              Export My Data (GDPR Art. 15 &amp; 20)
            </h2>
            <p className="mt-1 text-xs" style={{ color: "var(--vc-text-muted)" }}>
              Download a complete machine-readable JSON archive of your profile, boards, comments,
              private cues, passkeys, sessions, and consent records.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExport()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg px-4 text-xs font-semibold disabled:opacity-60"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download JSON export
          </button>
        </div>
      </section>

      <section
        className="rounded-2xl border p-6"
        style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}
      >
        <h2 className="text-lg font-bold">Consent Ledger (GDPR Art. 7 &amp; EU AI Act)</h2>
        <div className="mt-4 divide-y" style={{ borderColor: "var(--vc-border)" }}>
          {CONSENT_ITEMS.map((item) => {
            const granted = Boolean(consents[item.purpose]?.granted);
            return (
              <div key={item.purpose} className="flex flex-wrap items-center justify-between gap-4 py-4">
                <div className="max-w-xl">
                  <p className="text-sm font-semibold">{item.title}</p>
                  <p className="mt-0.5 text-xs" style={{ color: "var(--vc-text-muted)" }}>
                    {item.desc}
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={granted}
                    onChange={(e) => void toggleConsent(item.purpose, e.target.checked)}
                    className="h-4 w-4 rounded"
                  />
                  <span>{granted ? "Granted" : "Off"}</span>
                </label>
              </div>
            );
          })}
        </div>
      </section>

      <section
        className="rounded-2xl border p-6"
        style={{
          backgroundColor: "var(--vc-surface)",
          borderColor: "var(--vc-danger)",
        }}
      >
        <h2 className="flex items-center gap-2 text-lg font-bold" style={{ color: "var(--vc-danger)" }}>
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          Delete Account (GDPR Art. 17)
        </h2>
        <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--vc-text-muted)" }}>
          Permanently scrubs your PII, deletes credentials and passkeys, and immediately revokes
          all Desktop and Mobile PWA sessions, WS tickets, and share links.
        </p>

        <form onSubmit={handleDeleteAccount} className="mt-4 flex flex-wrap gap-2">
          <input
            type="email"
            required
            aria-label="Confirm email address"
            placeholder="Type your email to confirm permanent erasure"
            value={confirmEmail}
            onChange={(e) => setConfirmEmail(e.target.value)}
            className="min-w-[240px] flex-1 rounded-lg border px-3 py-2 text-sm"
            style={{
              backgroundColor: "var(--vc-surface-elevated)",
              borderColor: "var(--vc-border)",
              color: "var(--vc-text)",
            }}
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg px-4 text-xs font-semibold disabled:opacity-60"
            style={{ backgroundColor: "var(--vc-danger)", color: "#ffffff" }}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Permanently delete account
          </button>
        </form>
      </section>
    </>
  );
}
