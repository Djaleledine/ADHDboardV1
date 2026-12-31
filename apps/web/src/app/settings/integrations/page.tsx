"use client";

import React, { useEffect, useState } from "react";
import { Plug, Sparkles, Webhook } from "lucide-react";

interface WebhookItem {
  id: string;
  url: string;
  events: string[];
  active: boolean;
}

interface OrgItem {
  id: string;
  name: string;
}

const INTEGRATIONS = [
  { id: "jira", name: "Jira", desc: "2-way sprint card & epic sync with webhook signing." },
  { id: "linear", name: "Linear", desc: "Turn board action items into Linear cycles." },
  { id: "github", name: "GitHub", desc: "Rich PR cards & issue status badges." },
  { id: "slack", name: "Slack", desc: "Signed event alerts & board snapshots." },
] as const;

export default function SettingsIntegrationsPage() {
  const [orgs, setOrgs] = useState<OrgItem[]>([]);
  const [orgId, setOrgId] = useState("");
  const [webhooks, setWebhooks] = useState<WebhookItem[]>([]);
  const [newUrl, setNewUrl] = useState("");
  const [euAiProvider, setEuAiProvider] = useState<"mistral" | "ollama">("mistral");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("velocanvas_eu_ai_provider");
      if (saved === "mistral" || saved === "ollama") setEuAiProvider(saved);
    } catch {
      // Ignore storage access errors in private browsing.
    }
  }, []);

  useEffect(() => {
    fetch("/api/orgs")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { organizations?: OrgItem[] } | null) => {
        const list = data?.organizations ?? [];
        setOrgs(list);
        const first = list[0];
        if (first) setOrgId(first.id);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!orgId) return;
    fetch(`/api/webhooks?orgId=${encodeURIComponent(orgId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { webhooks?: WebhookItem[] } | null) => setWebhooks(data?.webhooks ?? []))
      .catch(() => setWebhooks([]));
  }, [orgId]);

  async function handleCreateWebhook(e: React.FormEvent) {
    e.preventDefault();
    if (!orgId) return;
    setError(null);
    setNotice(null);
    const res = await fetch("/api/webhooks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orgId,
        url: newUrl,
        events: ["board.updated", "comment.created"],
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { message?: string; webhook?: WebhookItem };
    if (!res.ok) {
      setError(data.message || "Could not create webhook.");
      return;
    }
    setNewUrl("");
    setNotice("Outbound HMAC-signed webhook added.");
    if (data.webhook) setWebhooks((prev) => [data.webhook!, ...prev]);
  }

  return (
    <>
      {error && (
        <div role="alert" className="rounded-xl border px-4 py-3 text-sm" style={{ borderColor: "var(--vc-danger)" }}>
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-xl border px-4 py-3 text-sm" style={{ borderColor: "var(--vc-success)" }}>
          {notice}
        </div>
      )}

      <section
        className="rounded-2xl border p-6"
        style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}
      >
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5" style={{ color: "var(--vc-accent)" }} aria-hidden="true" />
          <h2 className="text-lg font-bold">EU AI provider preference</h2>
        </div>
        <p className="mt-1 text-xs" style={{ color: "var(--vc-text-muted)" }}>
          Default cloud AI routes to Mistral AI in Europe. Self-hosted Ollama is available for
          private server deployments. Saved locally in this browser.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          {(
            [
              { id: "mistral", label: "Mistral AI (EU cloud)" },
              { id: "ollama", label: "Self-hosted Ollama (private server)" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setEuAiProvider(opt.id);
                try {
                  window.localStorage.setItem("velocanvas_eu_ai_provider", opt.id);
                } catch {
                  // Ignore storage access errors.
                }
                setNotice(`Saved locally: ${opt.label}.`);
              }}
              className="min-h-[40px] rounded-lg border px-4 text-xs font-semibold"
              style={
                euAiProvider === opt.id
                  ? {
                      backgroundColor: "var(--vc-accent)",
                      borderColor: "var(--vc-accent)",
                      color: "var(--vc-accent-contrast)",
                    }
                  : {
                      backgroundColor: "var(--vc-surface-elevated)",
                      borderColor: "var(--vc-border)",
                    }
              }
            >
              {opt.label}
            </button>
          ))}
        </div>
      </section>

      <section
        className="rounded-2xl border p-6"
        style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}
      >
        <div className="flex items-center gap-2">
          <Plug className="h-5 w-5" style={{ color: "var(--vc-accent)" }} aria-hidden="true" />
          <h2 className="text-lg font-bold">Connected Apps</h2>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {INTEGRATIONS.map((intg) => (
            <div
              key={intg.id}
              className="rounded-xl border p-4"
              style={{ borderColor: "var(--vc-border)", backgroundColor: "var(--vc-surface-elevated)" }}
            >
              <p className="text-sm font-semibold">{intg.name}</p>
              <p className="mt-1 text-xs" style={{ color: "var(--vc-text-muted)" }}>
                {intg.desc}
              </p>
              <p className="mt-3 text-[11px] font-medium" style={{ color: "var(--vc-accent)" }}>
                Available via workspace sync
              </p>
            </div>
          ))}
        </div>
      </section>

      <section
        className="rounded-2xl border p-6"
        style={{ backgroundColor: "var(--vc-surface)", borderColor: "var(--vc-border)" }}
      >
        <div className="flex items-center gap-2">
          <Webhook className="h-5 w-5" style={{ color: "var(--vc-accent)" }} aria-hidden="true" />
          <h2 className="text-lg font-bold">Outbound Webhooks</h2>
        </div>
        {orgs.length > 0 && (
          <form onSubmit={handleCreateWebhook} className="mt-4 flex flex-wrap gap-2">
            <input
              type="url"
              required
              placeholder="https://example.eu/webhooks/velocanvas"
              aria-label="Webhook URL"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              className="min-w-[240px] flex-1 rounded-lg border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: "var(--vc-border)",
                color: "var(--vc-text)",
              }}
            />
            <button
              type="submit"
              className="min-h-[40px] rounded-lg px-4 text-xs font-semibold"
              style={{
                backgroundColor: "var(--vc-accent)",
                color: "var(--vc-accent-contrast)",
              }}
            >
              Add webhook
            </button>
          </form>
        )}

        <div className="mt-4 divide-y" style={{ borderColor: "var(--vc-border)" }}>
          {webhooks.length === 0 ? (
            <p className="py-3 text-xs" style={{ color: "var(--vc-text-muted)" }}>
              No outbound webhooks configured yet.
            </p>
          ) : (
            webhooks.map((w) => (
              <div key={w.id} className="py-3 text-xs">
                <p className="font-mono font-medium">{w.url}</p>
                <p style={{ color: "var(--vc-text-muted)" }}>
                  Events: {w.events.join(", ")} · {w.active ? "active" : "paused"}
                </p>
              </div>
            ))
          )}
        </div>
      </section>
    </>
  );
}
