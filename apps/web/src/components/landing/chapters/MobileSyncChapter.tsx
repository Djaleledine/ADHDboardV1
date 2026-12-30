"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Camera, Mic, QrCode, Smartphone, WifiOff } from "lucide-react";

const FEATURES = [
  { icon: WifiOff, label: "IndexedDB offline-first CRDT sync" },
  { icon: Mic, label: "60s Voice Brain-Dump capture" },
  { icon: Camera, label: "Instant Whiteboard / QR Camera Scan" },
  { icon: QrCode, label: "Zero-login twin-stage pairing" },
] as const;

export function MobileSyncChapter() {
  return (
    <section
      id="chapter-5"
      data-chapter="5"
      aria-labelledby="mobile-sync-heading"
      className="vc-chapter"
    >
      <div className="vc-chapter-card">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sky-400">
          05 · Local-First CRDT &amp; Mobile Companion
        </p>

        <h2 id="mobile-sync-heading" className="vc-chapter-title">
          One Board Across Desktop and Pocket
        </h2>

        <p className="text-sm sm:text-base text-[var(--vc-text-muted)] leading-relaxed">
          Work completely offline with conflict-free Yjs CRDTs persisted in IndexedDB. Scan a room QR code to pair your phone as a live teleprompter, voice capture pad, or touch canvas—deltas stream both ways instantaneously.
        </p>

        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {FEATURES.map(({ icon: Icon, label }) => (
            <li
              key={label}
              className="flex items-center gap-2.5 rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 py-2.5 text-xs font-medium text-[var(--vc-text)]"
            >
              <Icon className="h-4 w-4 shrink-0 text-[var(--vc-accent)]" aria-hidden="true" />
              <span>{label}</span>
            </li>
          ))}
        </ul>

        <div className="pt-2">
          <Link
            href="/m"
            onClick={() => {
              document.cookie = "vc_device_pref=mobile; Path=/; Max-Age=2592000; SameSite=Lax";
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--vc-accent)] bg-sky-500/15 px-4 py-2.5 text-xs font-semibold text-[var(--vc-text)] transition-colors hover:bg-sky-500/25"
          >
            <Smartphone className="h-4 w-4 text-[var(--vc-accent)]" aria-hidden="true" />
            Open Mobile Companion (/m)
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
