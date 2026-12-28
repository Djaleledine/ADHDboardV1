import React from "react";
import Link from "next/link";
import { WifiOff, ArrowRight } from "lucide-react";

export default function MobileOfflinePage() {
  return (
    <div className="vc-mobile-shell flex flex-col items-center justify-center p-6 text-center gap-4 bg-[var(--vc-bg)] text-[var(--vc-text)]">
      <span className="h-14 w-14 rounded-full border border-[var(--vc-border-strong)] bg-[var(--vc-surface)] inline-flex items-center justify-center text-[var(--vc-warning)]">
        <WifiOff className="w-7 h-7" aria-hidden="true" />
      </span>
      <div className="space-y-1.5 max-w-xs">
        <h1 className="text-lg font-bold">You&apos;re offline</h1>
        <p className="text-sm text-[var(--vc-text-muted)]">
          VeloCanvas keeps working locally on your device. Changes queue safely and sync when
          you&apos;re back online.
        </p>
      </div>
      <div className="flex flex-col gap-2 w-full max-w-xs pt-2">
        <Link
          href="/m/room/sandbox-local"
          className="min-h-[48px] rounded-[var(--vc-radius-lg)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] font-semibold text-sm inline-flex items-center justify-center gap-2"
        >
          <span>Open Local Board</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
        <Link
          href="/m/focus"
          className="min-h-[48px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface)] font-medium text-sm inline-flex items-center justify-center"
        >
          Open Focus &amp; Soundscapes
        </Link>
      </div>
    </div>
  );
}
