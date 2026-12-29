"use client";

import React, { useState } from "react";
import { CloudUpload, HardDrive, Loader2, X } from "lucide-react";

export interface SandboxBannerProps {
  visible?: boolean;
  stacked?: boolean;
  boardTitle?: string;
  companyTab?: string;
  pendingQueuedCount?: number;
  expiredSession?: boolean;
  getSnapshotBase64?: () => Promise<string | null> | string | null;
  onImported?: (result: { boardId: string; workspaceId: string }) => void;
  onRequestSignIn?: () => void;
  onDismiss?: () => void;
}

export function SandboxBanner({
  visible = true,
  stacked = false,
  boardTitle = "Local Sandbox Board",
  companyTab = "sales",
  pendingQueuedCount = 0,
  expiredSession = false,
  getSnapshotBase64,
  onImported,
  onRequestSignIn,
  onDismiss,
}: SandboxBannerProps) {
  const [dismissed, setDismissed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!visible || dismissed) return null;

  const handleSaveToWorkspace = async () => {
    if (saving) return;
    setError(null);
    if (expiredSession && onRequestSignIn) {
      onRequestSignIn();
      return;
    }

    if (!getSnapshotBase64) {
      if (onRequestSignIn) {
        onRequestSignIn();
      } else if (typeof window !== "undefined") {
        window.location.href = "/api/auth/oidc/google";
      }
      return;
    }

    setSaving(true);
    try {
      const snapshotBase64 = await getSnapshotBase64();
      if (!snapshotBase64) {
        throw new Error("Could not encode local board snapshot.");
      }
      const res = await fetch("/api/boards/import-local", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: boardTitle,
          companyTab,
          snapshotBase64,
        }),
      });
      if (res.status === 401) {
        if (onRequestSignIn) {
          onRequestSignIn();
        } else if (typeof window !== "undefined") {
          window.location.href = "/api/auth/oidc/google";
        }
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
        throw new Error(body?.message ?? body?.error ?? `Import failed (${res.status})`);
      }
      const data = (await res.json()) as { boardId: string; workspaceId: string };
      onImported?.(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save board to workspace");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      onPointerDown={(e) => e.stopPropagation()}
      className={`${
        stacked
          ? "pointer-events-auto"
          : "fixed bottom-4 left-1/2 -translate-x-1/2 z-[var(--vc-z-hud-dock)]"
      } max-w-[92vw] flex items-center gap-3 px-4 py-2 rounded-2xl border shadow-2xl backdrop-blur-xl text-xs ${
        expiredSession
          ? "bg-amber-950/95 border-amber-500/40 text-amber-100"
          : "os-glass"
      }`}
    >
      <HardDrive
        className={`w-4 h-4 shrink-0 ${expiredSession ? "text-amber-400" : "text-[var(--vc-accent)]"}`}
        aria-hidden="true"
      />
      <div className="min-w-0">
        {expiredSession ? (
          <span>
            Session expired — local edits safely queued ({pendingQueuedCount}). Re-authenticate to
            sync.
          </span>
        ) : (
          <span>
            Local Sandbox Mode — saved in your browser IndexedDB. No sign-in required.
          </span>
        )}
        {error && (
          <span role="alert" className="block text-[11px] text-rose-400 mt-0.5">
            {error}
          </span>
        )}
      </div>

      <button
        type="button"
        disabled={saving}
        onClick={() => void handleSaveToWorkspace()}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold text-[11px] shrink-0 transition-colors disabled:opacity-60 ${
          expiredSession
            ? "bg-amber-400 hover:bg-amber-300 text-slate-950"
            : "bg-[var(--vc-accent)] hover:opacity-90 text-[var(--vc-accent-contrast)]"
        }`}
      >
        {saving ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        {expiredSession ? "Re-authenticate" : "Sign in & Save to Workspace"}
      </button>

      <button
        type="button"
        aria-label="Dismiss sandbox banner"
        onClick={() => {
          setDismissed(true);
          onDismiss?.();
        }}
        className="p-1 rounded-lg os-text-muted hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)] shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
