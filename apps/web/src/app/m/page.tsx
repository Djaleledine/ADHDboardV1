"use client";

import React from "react";
import Link from "next/link";
import {
  Camera,
  FolderKanban,
  Mic,
  Play,
  QrCode,
  Smartphone,
  Target,
} from "lucide-react";
import { MobileAppShell } from "../../components/mobile/MobileAppShell";

export default function MobileHomePage() {
  return (
    <MobileAppShell title="VeloCanvas" desktopHref="/">
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <section className="rounded-[var(--vc-radius-2xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-4 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--vc-accent)]">
            Installable EU Spatial PWA
          </p>
          <h1 className="text-xl font-bold tracking-tight">Your mobile workspace &amp; call HUD</h1>
          <p className="text-xs text-[var(--vc-text-muted)] leading-relaxed">
            Offline-ready Rust/WASM board, 60s voice capture, Pomodoro focus studio, and instant QR
            pairing with your PC call deck.
          </p>
        </section>

        <div className="grid grid-cols-2 gap-3">
          <Link
            href="/m/capture?mode=voice"
            className="min-h-[104px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-3.5 flex flex-col justify-between hover:bg-[var(--vc-surface-hover)]"
          >
            <Mic className="w-6 h-6 text-[var(--vc-accent)]" />
            <div>
              <div className="text-sm font-semibold">Voice Dump</div>
              <div className="text-[11px] text-[var(--vc-text-muted)]">60s to Mobile Inbox</div>
            </div>
          </Link>

          <Link
            href="/m/capture?mode=camera"
            className="min-h-[104px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-3.5 flex flex-col justify-between hover:bg-[var(--vc-surface-hover)]"
          >
            <Camera className="w-6 h-6 text-[var(--vc-warning)]" />
            <div>
              <div className="text-sm font-semibold">Snap Board</div>
              <div className="text-[11px] text-[var(--vc-text-muted)]">Auto WebP scan</div>
            </div>
          </Link>

          <Link
            href="/m/focus"
            className="min-h-[104px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-3.5 flex flex-col justify-between hover:bg-[var(--vc-surface-hover)]"
          >
            <Target className="w-6 h-6 text-[var(--vc-success)]" />
            <div>
              <div className="text-sm font-semibold">Focus Studio</div>
              <div className="text-[11px] text-[var(--vc-text-muted)]">Timer + Soundscapes</div>
            </div>
          </Link>

          <Link
            href="/m/pair"
            className="min-h-[104px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-3.5 flex flex-col justify-between hover:bg-[var(--vc-surface-hover)]"
          >
            <QrCode className="w-6 h-6 text-[var(--vc-accent)]" />
            <div>
              <div className="text-sm font-semibold">Pair PC</div>
              <div className="text-[11px] text-[var(--vc-text-muted)]">2nd-screen Cue HUD</div>
            </div>
          </Link>
        </div>

        <div className="space-y-2">
          <Link
            href="/m/boards"
            className="w-full min-h-[56px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-4 py-3 flex items-center gap-3 hover:bg-[var(--vc-surface-hover)]"
          >
            <FolderKanban className="w-5 h-5 text-[var(--vc-accent)] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">My Boards</div>
              <div className="text-xs text-[var(--vc-text-muted)]">Open synced team &amp; personal rooms</div>
            </div>
          </Link>

          <Link
            href="/m/remote"
            className="w-full min-h-[56px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-4 py-3 flex items-center gap-3 hover:bg-[var(--vc-surface-hover)]"
          >
            <Smartphone className="w-5 h-5 text-[var(--vc-success)] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">AMOLED Call Remote</div>
              <div className="text-xs text-[var(--vc-text-muted)]">Teleprompter, slides &amp; laser</div>
            </div>
          </Link>

          <Link
            href="/m/room/sandbox-local"
            className="w-full min-h-[56px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-accent)] bg-[var(--vc-surface-elevated)] px-4 py-3 flex items-center gap-3"
          >
            <Play className="w-5 h-5 text-[var(--vc-accent)] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">Open Offline Mobile Board</div>
              <div className="text-xs text-[var(--vc-text-muted)]">Instant local 60 FPS canvas</div>
            </div>
          </Link>
        </div>
      </div>
    </MobileAppShell>
  );
}
