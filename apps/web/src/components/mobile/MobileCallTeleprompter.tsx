"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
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
      "100% EU hosting: Vercel fra1 + Railway ams + EU Postgres 16",
      "Zero US trackers or third-party runtime CDN calls",
      "GDPR Art. 28 DPA & one-click Art. 15/17 DSAR built in",
    ],
  },
  {
    id: "pricing",
    label: "Pricing & VAT",
    bullets: [
      "Free €0 (3 seats), Team €12/seat/mo (€10 annual), Business €22",
      "EU VIES reverse charge + SEPA / Bancontact / iDEAL",
      "Mandatory FR/DE 3-click cancel — no lock-in",
    ],
  },
  {
    id: "security",
    label: "Security",
    bullets: [
      "Single-use 60s HMAC-SHA256 WS tickets",
      "AES-256-GCM OIDC cookies + FIDO2 Passkeys",
      "Optional air-gapped Ollama + Whisper Docker profile",
    ],
  },
];

/**
 * AMOLED high-contrast 2nd-screen Private Live Call Cue Teleprompter & Presentation Remote.
 * - Wake Lock API keep-awake while on calls
 * - Vibration API haptic pulse on incoming `companion-cue-fire`
 * - 1–9 battlecard quick switcher
 * - Next/Prev slide controls + Touchpad Laser pointer
 */
export function MobileCallTeleprompter({
  cues,
  activeCueId = null,
  slideIndex = 0,
  slideCount = 1,
  onFireCue,
  onSlideChange,
  onLaserMove,
}: MobileCallTeleprompterProps) {
  const cueList = cues && cues.length > 0 ? cues : DEFAULT_CUES;
  const [selectedId, setSelectedId] = useState<string>(activeCueId ?? cueList[0]?.id ?? "");
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [laserActive, setLaserActive] = useState(false);

  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const prevExternalCueRef = useRef<string | null>(activeCueId);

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
      if (!onLaserMove) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / Math.max(1, rect.width)));
      const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / Math.max(1, rect.height)));
      onLaserMove({ x, y, active });
    },
    [onLaserMove],
  );

  return (
    <div className="flex flex-col h-full w-full overflow-y-auto bg-black text-zinc-50 p-3 gap-3">
      {/* Status & Wake Lock Toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-sky-400">
          <Vibrate className="w-4 h-4" />
          <span>Private Call Cue HUD</span>
        </div>
        <button
          type="button"
          onClick={() => void (wakeLockActive ? releaseWakeLock() : requestWakeLock())}
          className={`min-h-[44px] px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 ${
            wakeLockActive
              ? "border-emerald-500/70 text-emerald-400 bg-zinc-950"
              : "border-zinc-700 text-zinc-400 bg-zinc-950"
          }`}
        >
          <SunMedium className="w-3.5 h-3.5" />
          <span>{wakeLockActive ? "Awake ON" : "Keep Awake"}</span>
        </button>
      </div>

      {/* High-Contrast Teleprompter Card */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 min-h-[168px] flex flex-col justify-between">
        {activeCue ? (
          <>
            <h2 className="text-lg font-bold tracking-tight text-white">{activeCue.label}</h2>
            <ul className="mt-3 space-y-2.5 text-[15px] leading-snug text-zinc-100">
              {activeCue.bullets.map((bullet, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-2 w-2 rounded-full bg-sky-400 shrink-0" aria-hidden="true" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-zinc-400">Waiting for battlecards from paired PC…</p>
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
              onClick={() => handleSelectCue(cue.id)}
              className={`min-h-[48px] rounded-xl border px-2 py-1.5 text-left flex flex-col justify-center ${
                selected
                  ? "border-sky-400 bg-sky-500/20 text-white"
                  : "border-zinc-800 bg-zinc-950 text-zinc-300"
              }`}
            >
              <span className="text-[10px] font-mono text-sky-400">{idx + 1}</span>
              <span className="text-xs font-semibold truncate">{cue.label}</span>
            </button>
          );
        })}
      </section>

      {/* Presentation Slide Controls */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <button
          type="button"
          onClick={() => onSlideChange?.(-1)}
          aria-label="Previous slide"
          className="min-h-[52px] rounded-xl border border-zinc-700 bg-zinc-950 text-white font-semibold text-sm inline-flex items-center justify-center gap-1"
        >
          <ChevronLeft className="w-5 h-5" />
          <span>Prev</span>
        </button>
        <span className="font-mono text-xs text-zinc-400 px-2">
          {Math.min(slideCount, slideIndex + 1)}/{Math.max(1, slideCount)}
        </span>
        <button
          type="button"
          onClick={() => onSlideChange?.(1)}
          aria-label="Next slide"
          className="min-h-[52px] rounded-xl bg-sky-400 text-black font-bold text-sm inline-flex items-center justify-center gap-1"
        >
          <span>Next</span>
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Touchpad Laser Pointer */}
      <div
        role="application"
        aria-label="Laser pointer touchpad"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setLaserActive(true);
          emitLaser(e, true);
        }}
        onPointerMove={(e) => {
          if (laserActive) emitLaser(e, true);
        }}
        onPointerUp={(e) => {
          setLaserActive(false);
          emitLaser(e, false);
        }}
        onPointerCancel={(e) => {
          setLaserActive(false);
          emitLaser(e, false);
        }}
        className={`flex-1 min-h-[112px] rounded-2xl border border-dashed flex flex-col items-center justify-center gap-1.5 touch-none select-none ${
          laserActive
            ? "border-rose-400 bg-rose-500/15 text-rose-300"
            : "border-zinc-700 bg-zinc-950 text-zinc-400"
        }`}
      >
        <Crosshair className="w-6 h-6" />
        <span className="text-xs font-semibold">
          {laserActive ? "Laser LIVE on PC screen" : "Drag here for Laser Pointer"}
        </span>
      </div>
    </div>
  );
}
