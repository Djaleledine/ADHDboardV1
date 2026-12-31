"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  EyeOff,
  QrCode,
  SunMedium,
  Vibrate,
} from "lucide-react";

export interface TeleprompterCueCard {
  id: string;
  label: string;
  bullets: string[];
  accent?: string;
}

export interface MobileCallTeleprompterProps {
  cues?: TeleprompterCueCard[];
  activeCueId?: string | null;
  slideIndex?: number;
  slideCount?: number;
  isPaired?: boolean;
  pairHref?: string;
  /** Emits `companion-cue-fire` when user picks a battlecard */
  onFireCue?: (cueId: string) => void;
  /** Emits `companion-slide` when user taps Next / Prev slide */
  onSlideChange?: (delta: -1 | 1) => void;
  /** Emits `companion-laser` normalized coords (0..1) while touching touchpad */
  onLaserMove?: (point: { x: number; y: number; active: boolean }) => void;
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

const DEFAULT_CUES: readonly TeleprompterCueCard[] = [
  {
    id: "eu-residency",
    label: "EU Residency",
    bullets: [
      "Hosted in Europe with GDPR data export & deletion built in",
      "No ad trackers or third-party analytics watching your calls",
      "Works offline and syncs cleanly when you reconnect",
    ],
  },
  {
    id: "pricing",
    label: "Pricing & VAT",
    bullets: [
      "Free €0 (3 seats), Team €12/seat/mo (€10 yearly), Business €22",
      "EU business VAT invoices plus SEPA, Bancontact, and iDEAL",
      "Simple 3-click cancellation — no surprise lock-in",
    ],
  },
  {
    id: "security",
    label: "Security",
    bullets: [
      "Private cues stay on your phone — never shown on screen share",
      "Role-based permissions for viewers, editors, and owners",
      "Passkey sign-in and optional self-hosted deployment",
    ],
  },
];

/**
 * Theme-aware 2nd-screen Private Call Cue Teleprompter & Presentation Remote.
 * Follows Light, Dark, and AMOLED `--vc-*` design tokens seamlessly.
 */
export function MobileCallTeleprompter({
  cues,
  activeCueId = null,
  slideIndex = 0,
  slideCount = 1,
  isPaired = false,
  pairHref = "/m/pair",
  onFireCue,
  onSlideChange,
  onLaserMove,
}: MobileCallTeleprompterProps) {
  const cueList = cues && cues.length > 0 ? cues : DEFAULT_CUES;
  const [selectedId, setSelectedId] = useState<string>(activeCueId ?? cueList[0]?.id ?? "");
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [laserPos, setLaserPos] = useState<{ x: number; y: number } | null>(null);

  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const prevExternalCueRef = useRef<string | null>(activeCueId);
  const laserActiveRef = useRef(false);

  // Trigger subtle haptic pulse whenever an incoming companion-cue-fire updates activeCueId
  useEffect(() => {
    if (activeCueId && activeCueId !== prevExternalCueRef.current) {
      setSelectedId(activeCueId);
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate([40, 30, 60]);
      }
    }
    prevExternalCueRef.current = activeCueId;
  }, [activeCueId]);

  // Screen Wake Lock API lifecycle
  const requestWakeLock = useCallback(async () => {
    if (typeof navigator === "undefined") return;
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock) return;
    try {
      const sentinel = await nav.wakeLock.request("screen");
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    setWakeLockActive(false);
    if (sentinel) {
      await sentinel.release().catch(() => {});
    }
  }, []);

  useEffect(() => {
    void requestWakeLock();
    const onVisibility = () => {
      if (document.visibilityState === "visible" && wakeLockRef.current === null) {
        void requestWakeLock();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      void releaseWakeLock();
    };
  }, [releaseWakeLock, requestWakeLock]);

  const activeCue = cueList.find((c) => c.id === selectedId) ?? cueList[0] ?? null;
  const safeSlideCount = Math.max(1, slideCount);
  const safeSlideNum = Math.min(safeSlideCount, Math.max(1, slideIndex + 1));
  const slidePct = (safeSlideNum / safeSlideCount) * 100;

  const handleSelectCue = useCallback(
    (cueId: string) => {
      setSelectedId(cueId);
      onFireCue?.(cueId);
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(25);
      }
    },
    [onFireCue],
  );

  const emitLaser = useCallback(
    (event: React.PointerEvent<HTMLDivElement>, active: boolean) => {
      const rect = event.currentTarget.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / Math.max(1, rect.width)));
      const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / Math.max(1, rect.height)));
      setLaserPos(active ? { x, y } : null);
      onLaserMove?.({ x, y, active });
    },
    [onLaserMove],
  );

  return (
    <div
      className="flex h-full w-full flex-col gap-3 overflow-y-auto px-3.5 pb-6 pt-3"
      style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text)" }}
    >
      {/* Top Status & Keep Awake Row */}
      <div className="flex items-center justify-between gap-2">
        <div
          className="inline-flex items-center gap-2 text-[13px] font-semibold"
          style={{ color: "var(--vc-accent)" }}
        >
          <Vibrate className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Private call cues</span>
        </div>
        <button
          type="button"
          onClick={() => void (wakeLockActive ? releaseWakeLock() : requestWakeLock())}
          aria-pressed={wakeLockActive}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors"
          style={
            wakeLockActive
              ? {
                  backgroundColor: "color-mix(in srgb, var(--vc-success) 14%, var(--vc-surface))",
                  borderColor: "var(--vc-success)",
                  color: "var(--vc-success)",
                }
              : {
                  backgroundColor: "var(--vc-surface)",
                  borderColor: "var(--vc-border-strong)",
                  color: "var(--vc-text-muted)",
                }
          }
        >
          <SunMedium className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{wakeLockActive ? "Awake ON" : "Keep Awake"}</span>
        </button>
      </div>

      {/* Helpful Pairing Banner when unpaired */}
      {!isPaired && (
        <div
          className="flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5"
          style={{
            backgroundColor: "color-mix(in srgb, var(--vc-accent) 9%, var(--vc-surface))",
            borderColor: "color-mix(in srgb, var(--vc-accent) 32%, transparent)",
          }}
        >
          <p className="text-[12px] leading-snug" style={{ color: "var(--vc-text)" }}>
            Try cues, slides, and laser below — or pair with your laptop.
          </p>
          <Link
            href={pairHref}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-opacity hover:opacity-90"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
            Pair PC
          </Link>
        </div>
      )}

      {/* Active Cue Teleprompter Card */}
      <section
        key={activeCue?.id ?? "empty"}
        aria-live="polite"
        className="relative flex min-h-[168px] flex-col justify-between overflow-hidden rounded-3xl border p-4 shadow-sm"
        style={{
          backgroundColor: "var(--vc-surface)",
          borderColor: "var(--vc-border-strong)",
        }}
      >
        <div
          className="absolute inset-y-0 left-0 w-1.5"
          style={{ backgroundColor: "var(--vc-accent)" }}
          aria-hidden="true"
        />
        {activeCue ? (
          <div className="pl-2">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                style={{
                  backgroundColor: "color-mix(in srgb, var(--vc-warning) 14%, transparent)",
                  color: "var(--vc-warning)",
                }}
              >
                <EyeOff className="h-3 w-3" aria-hidden="true" />
                Only you see this
              </span>
              <span
                className="font-mono text-[11px] font-semibold"
                style={{ color: "var(--vc-text-muted)" }}
              >
                Cue {cueList.findIndex((c) => c.id === activeCue.id) + 1}/{cueList.length}
              </span>
            </div>
            <h2 className="text-xl font-extrabold tracking-tight">{activeCue.label}</h2>
            <ul className="mt-3 space-y-2.5 text-[15px] leading-snug">
              {activeCue.bullets.map((bullet, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span
                    className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: "var(--vc-accent)" }}
                    aria-hidden="true"
                  />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="pl-2 text-sm" style={{ color: "var(--vc-text-muted)" }}>
            Waiting for cue cards from your laptop…
          </p>
        )}
      </section>

      {/* 1-9 Quick Switcher Grid */}
      <section aria-label="Battlecard quick switcher" className="grid grid-cols-3 gap-2">
        {cueList.slice(0, 9).map((cue, idx) => {
          const selected = cue.id === activeCue?.id;
          return (
            <button
              key={cue.id}
              type="button"
              aria-pressed={selected}
              onClick={() => handleSelectCue(cue.id)}
              className="flex min-h-[52px] flex-col justify-center rounded-2xl border px-3 py-2 text-left shadow-sm transition-all active:scale-[0.98]"
              style={
                selected
                  ? {
                      backgroundColor: "color-mix(in srgb, var(--vc-accent) 14%, var(--vc-surface))",
                      borderColor: "var(--vc-accent)",
                      color: "var(--vc-text)",
                      boxShadow: "0 0 0 2px color-mix(in srgb, var(--vc-accent) 22%, transparent)",
                    }
                  : {
                      backgroundColor: "var(--vc-surface)",
                      borderColor: "var(--vc-border)",
                      color: "var(--vc-text)",
                    }
              }
            >
              <span
                className="font-mono text-[11px] font-bold"
                style={{ color: "var(--vc-accent)" }}
              >
                {idx + 1}
              </span>
              <span className="truncate text-[12px] font-semibold">{cue.label}</span>
            </button>
          );
        })}
      </section>

      {/* Slide Controls Card with Progress Bar */}
      <section
        aria-label="Slide controls"
        className="space-y-2.5 rounded-3xl border p-3.5 shadow-sm"
        style={{
          backgroundColor: "var(--vc-surface)",
          borderColor: "var(--vc-border-strong)",
        }}
      >
        <div className="flex items-center justify-between text-[12px] font-semibold">
          <span style={{ color: "var(--vc-text-muted)" }}>Slide deck</span>
          <span className="font-mono tabular-nums" style={{ color: "var(--vc-text)" }}>
            {safeSlideNum} / {safeSlideCount}
          </span>
        </div>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full"
          style={{ backgroundColor: "var(--vc-surface-elevated)" }}
          aria-hidden="true"
        >
          <div
            className="h-full rounded-full transition-all duration-200"
            style={{ width: `${slidePct}%`, backgroundColor: "var(--vc-accent)" }}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onSlideChange?.(-1)}
            disabled={safeSlideNum <= 1}
            aria-label="Previous slide"
            className="inline-flex min-h-[52px] items-center justify-center gap-1.5 rounded-2xl border text-[14px] font-semibold transition-transform active:scale-[0.98] disabled:opacity-40"
            style={{
              backgroundColor: "var(--vc-surface-elevated)",
              borderColor: "var(--vc-border-strong)",
              color: "var(--vc-text)",
            }}
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            <span>Prev</span>
          </button>
          <button
            type="button"
            onClick={() => onSlideChange?.(1)}
            disabled={safeSlideNum >= safeSlideCount}
            aria-label="Next slide"
            className="inline-flex min-h-[52px] items-center justify-center gap-1.5 rounded-2xl text-[14px] font-bold transition-transform active:scale-[0.98] disabled:opacity-40"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            <span>Next</span>
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Interactive Live Laser Touchpad */}
      <div
        role="application"
        aria-label="Laser pointer touchpad"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          laserActiveRef.current = true;
          emitLaser(e, true);
        }}
        onPointerMove={(e) => {
          if (laserActiveRef.current) emitLaser(e, true);
        }}
        onPointerUp={(e) => {
          laserActiveRef.current = false;
          emitLaser(e, false);
        }}
        onPointerCancel={(e) => {
          laserActiveRef.current = false;
          emitLaser(e, false);
        }}
        className="relative flex min-h-[136px] flex-1 flex-col items-center justify-center gap-2 overflow-hidden rounded-3xl border-2 border-dashed select-none touch-none shadow-sm transition-colors"
        style={{
          backgroundColor: laserPos
            ? "color-mix(in srgb, var(--vc-danger) 10%, var(--vc-surface))"
            : "var(--vc-canvas-bg)",
          borderColor: laserPos ? "var(--vc-danger)" : "var(--vc-border-strong)",
          backgroundImage: "radial-gradient(var(--vc-dot) 1px, transparent 1px)",
          backgroundSize: "16px 16px",
        }}
      >
        {laserPos && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{
              left: `${laserPos.x * 100}%`,
              top: `${laserPos.y * 100}%`,
              backgroundColor: "color-mix(in srgb, var(--vc-danger) 30%, transparent)",
              boxShadow: "0 0 0 4px color-mix(in srgb, var(--vc-danger) 18%, transparent)",
            }}
          >
            <span
              className="absolute inset-2 rounded-full"
              style={{ backgroundColor: "var(--vc-danger)" }}
            />
          </span>
        )}
        <Crosshair
          className="h-6 w-6"
          style={{ color: laserPos ? "var(--vc-danger)" : "var(--vc-accent)" }}
          aria-hidden="true"
        />
        <span
          className="text-[13px] font-semibold"
          style={{ color: laserPos ? "var(--vc-danger)" : "var(--vc-text)" }}
        >
          {laserPos ? "Laser active" : "Touch & drag for Laser Pointer"}
        </span>
        <span className="text-[11px]" style={{ color: "var(--vc-text-muted)" }}>
          {laserPos
            ? `${Math.round(laserPos.x * 100)}% × ${Math.round(laserPos.y * 100)}%`
            : isPaired
              ? "Moves a red dot live on your shared screen"
              : "Preview touchpad — pair PC to control screen"}
        </span>
      </div>
    </div>
  );
}
