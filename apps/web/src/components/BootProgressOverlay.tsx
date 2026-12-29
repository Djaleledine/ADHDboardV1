"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, WifiOff } from "lucide-react";

export type BootStage = "wasm" | "storage" | "sync" | "ready";

export interface BootProgressOverlayProps {
  stage: BootStage;
  progress: number;
  error?: string | null;
  onContinueOffline?: () => void;
  onRetry?: () => void;
}

const STAGE_LABELS: Record<BootStage, string> = {
  wasm: "Loading Rust/WASM spatial engine…",
  storage: "Opening local-first storage…",
  sync: "Syncing workspace state…",
  ready: "Workspace ready",
};

const RECOVERY_DELAY_MS = 8_000;

export function BootProgressOverlay({
  stage,
  progress,
  error,
  onContinueOffline,
  onRetry,
}: BootProgressOverlayProps) {
  const [showRecovery, setShowRecovery] = useState(false);

  const clampedProgress = Math.max(0, Math.min(100, Math.round(progress)));
  const stageLabel = STAGE_LABELS[stage];

  useEffect(() => {
    if (stage === "ready") {
      setShowRecovery(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setShowRecovery(true);
    }, RECOVERY_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [stage]);

  if (stage === "ready") {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[400] flex flex-col items-center justify-center px-6 select-none bg-[var(--vc-bg)] text-[var(--vc-text)]"
      role="status"
      aria-live="polite"
    >
      <div className="w-full max-w-sm flex flex-col items-center gap-5 rounded-2xl border border-[var(--vc-border)] bg-[var(--vc-surface)] p-6 shadow-2xl">
        <div
          className="w-12 h-12 rounded-2xl flex items-center justify-center shadow-lg bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
          aria-hidden="true"
        >
          <span className="text-lg font-black tracking-tight">VC</span>
        </div>

        <div className="w-full text-center space-y-1">
          <div className="text-sm font-bold tracking-tight text-[var(--vc-text)]">
            Starting VeloCanvas Workspace
          </div>
          <div className="text-xs text-[var(--vc-text-muted)]">{stageLabel}</div>
        </div>

        <div className="w-full space-y-2">
          <div
            role="progressbar"
            aria-label="Workspace loading progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={clampedProgress}
            aria-valuetext={`${clampedProgress}% — ${stageLabel}`}
            className="h-2 w-full overflow-hidden rounded-full bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)]"
          >
            <div
              className="h-full rounded-full bg-[var(--vc-accent)] transition-all duration-300 ease-out"
              style={{ width: `${clampedProgress}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono text-[var(--vc-text-muted)]">
            <span className="uppercase">{stage}</span>
            <span>{clampedProgress}%</span>
          </div>
        </div>

        {error && (
          <p className="w-full rounded-xl border border-[var(--vc-warning)] bg-[var(--vc-surface-elevated)] px-3 py-2 text-[11px] text-[var(--vc-text-muted)] break-words">
            {error}
          </p>
        )}

        {showRecovery && (
          <div className="w-full flex flex-col gap-2 pt-1">
            <p className="text-center text-[11px] text-[var(--vc-text-muted)]">
              Taking longer than expected. You can keep working offline or retry.
            </p>
            <div className="flex items-center justify-center gap-2">
              {onContinueOffline && (
                <button
                  type="button"
                  onClick={onContinueOffline}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--vc-border-strong)] bg-[var(--vc-surface-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)]"
                >
                  <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                  Continue Offline
                </button>
              )}
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--vc-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--vc-accent-contrast)] hover:opacity-90"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Retry
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
