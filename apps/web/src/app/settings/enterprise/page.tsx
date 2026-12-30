"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Download, Key, ShieldCheck } from "lucide-react";

interface OrgOption {
  id: string;
  name: string;
  plan: string;
  role: string;
}

export default function SettingsEnterprisePage() {
  const [orgs, setOrgs] = useState<OrgOption[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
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

  async function handleDownloadPack() {
    if (!selectedOrgId) return;
    setError(null);
    setStatus(null);
    setDownloading(true);
    try {
      const res = await fetch(
        `/api/enterprise/compliance-pack?orgId=${encodeURIComponent(selectedOrgId)}`
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        setError(data.message || "Admin or Owner role is required to export the Compliance Pack.");
        return;
      }
      const checksum = res.headers.get("X-Content-Checksum-SHA256");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `velocanvas-compliance-pack-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatus(
        checksum
          ? `Compliance Pack downloaded (SHA-256: ${checksum.slice(0, 16)}…).`
          : "Compliance Pack downloaded."
      );
    } catch {
      setError("Network error while downloading Compliance Pack.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <>
      {error && (
        <div role="alert" className="rounded-xl border px-4 py-3 text-sm" style={{ borderColor: "var(--vc-danger)" }}>
          {error}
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
              <ShieldCheck className="h-5 w-5" style={{ color: "var(--vc-success)" }} aria-hidden="true" />
              Compliance Evidence Pack (Admin / Owner)
            </h2>
            <p className="mt-1 text-xs" style={{ color: "var(--vc-text-muted)" }}>
              Exports your organization RBAC snapshot, active share links, SCIM token inventory,
              and audit log summary with a verifiable SHA-256 checksum.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {orgs.length > 1 && (
              <select
                aria-label="Organization"
                value={selectedOrgId}
                onChange={(e) => setSelectedOrgId(e.target.value)}
                className="rounded-lg border px-3 py-2 text-xs"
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
            <button
              type="button"
              disabled={downloading || !selectedOrgId}
              onClick={() => void handleDownloadPack()}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg px-4 text-xs font-semibold disabled:opacity-60"
              style={{
                backgroundColor: "var(--vc-accent)",
                color: "var(--vc-accent-contrast)",
              }}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {downloading ? "Generating…" : "Download Compliance Pack"}
            </button>
          </div>
        </div>
      </section>

      <section
        className="rounded-2xl border p-6"
        style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}
      >
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Key className="h-5 w-5" style={{ color: "var(--vc-accent)" }} aria-hidden="true" />
          SAML / OIDC SSO &amp; SCIM 2.0 Provisioning
        </h2>
        <p className="mt-2 text-xs leading-relaxed" style={{ color: "var(--vc-text-muted)" }}>
          Connect Microsoft Entra ID, Keycloak, Authentik, or Okta. SCIM 2.0 endpoints are live at{" "}
          <code className="font-mono">/api/scim/v2/Users</code> and{" "}
          <code className="font-mono">/api/scim/v2/Groups</code> (Bearer token authenticated).
        </p>
        <div className="mt-4 flex flex-wrap gap-3 text-xs">
          <Link
            href="/trust"
            className="rounded-lg border px-3.5 py-2 font-medium"
            style={{ borderColor: "var(--vc-border-strong)" }}
          >
            EU Trust Center
          </Link>
          <Link
            href="/legal/dpa"
            className="rounded-lg border px-3.5 py-2 font-medium"
            style={{ borderColor: "var(--vc-border)" }}
          >
            Data Processing Agreement (Art. 28)
          </Link>
        </div>
      </section>
    </>
  );
}
