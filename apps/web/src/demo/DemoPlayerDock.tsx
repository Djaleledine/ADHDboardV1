"use client";

import React from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Hand,
  Pause,
  Play,
  RotateCcw,
  Scale,
} from "lucide-react";
import type { DemoAct, DemoCaptionLang } from "./types";

export interface DemoPlayerDockProps {
  acts: DemoAct[];
  actIndex: number;
  actProgress: number;
  playing: boolean;
  speed: 1 | 1.5;
  lang: DemoCaptionLang;
  userControl: boolean;
  caption: string;
  onTogglePlay: () => void;
  onPrevAct: () => void;
  onNextAct: () => void;
  onSeekAct: (index: number) => void;
  onToggleSpeed: () => void;
  onSelectLang: (lang: DemoCaptionLang) => void;
  onTakeControl: () => void;
  onReset: () => void;
  onOpenCompare: () => void;
  compact?: boolean;
}

export function DemoPlayerDock({
  acts,
  actIndex,
  actProgress,
  playing,
  speed,
  lang,
  userControl,
  caption,
  onTogglePlay,
  onPrevAct,
  onNextAct,
  onSeekAct,
  onToggleSpeed,
  onSelectLang,
  onTakeControl,
  onReset,
  onOpenCompare,
  compact = false,
}: DemoPlayerDockProps) {
  return (
    <section
      aria-label="Interactive demo player controls"
      className="fixed bottom-3 left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-5xl -translate-x-1/2 rounded-2xl border p-3 shadow-2xl backdrop-blur"
      style={{
        backgroundColor: "var(--vc-surface-glass)",
        borderColor: "var(--vc-border-strong)",
        color: "var(--vc-text)",
        paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))",
      }}
    >
      {/* Live subtitles */}
      <p
        aria-live="polite"
        className="mb-2.5 text-center text-xs font-medium leading-snug sm:text-sm"
      >
        {userControl
          ? "You have control! Drag cards, toggle checklists, adjust calculator inputs, or add a note."
          : caption}
      </p>

      {/* Act chapter pills */}
      <div className="mb-2.5 flex items-center gap-1 overflow-x-auto pb-0.5" aria-label="Demo acts">
        {acts.map((act, idx) => {
          const active = idx === actIndex;
          const pct = idx < actIndex ? 100 : active ? Math.round(actProgress * 100) : 0;
          return (
            <button
              key={act.id}
              type="button"
              onClick={() => onSeekAct(idx)}
              aria-current={active ? "step" : undefined}
              className="relative min-h-[28px] min-w-[54px] flex-1 overflow-hidden rounded-lg border px-2 text-[10px] font-semibold transition"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: active ? "var(--vc-accent)" : "var(--vc-border)",
                color: active ? "var(--vc-text)" : "var(--vc-text-muted)",
              }}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 opacity-25"
                style={{
                  width: `${pct}%`,
                  backgroundColor: "var(--vc-accent)",
                }}
              />
              <span className="relative z-10 truncate">
                {idx + 1}. {compact ? "" : act.shortLabel}
              </span>
            </button>
          );
        })}
      </div>

      {/* Transport + Language + CTAs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPrevAct}
            aria-label="Previous act"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border hover:opacity-80"
            style={{ borderColor: "var(--vc-border)", backgroundColor: "var(--vc-surface-elevated)" }}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={playing ? "Pause demo" : "Play demo"}
            className="flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold"
            style={{ backgroundColor: "var(--vc-accent)", color: "var(--vc-accent-contrast)" }}
          >
            {playing ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>{playing ? "Pause" : "Play"}</span>
          </button>
          <button
            type="button"
            onClick={onNextAct}
            aria-label="Next act"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border hover:opacity-80"
            style={{ borderColor: "var(--vc-border)", backgroundColor: "var(--vc-surface-elevated)" }}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleSpeed}
            aria-label="Toggle playback speed"
            className="min-h-[38px] rounded-lg border px-2.5 text-xs font-semibold"
            style={{ borderColor: "var(--vc-border)", backgroundColor: "var(--vc-surface-elevated)" }}
          >
            {speed}×
          </button>

          <div className="hidden items-center rounded-lg border p-0.5 text-[11px] font-semibold sm:inline-flex" style={{ borderColor: "var(--vc-border)" }}>
            {(["en", "fr", "de"] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onSelectLang(code)}
                aria-pressed={lang === code}
                className="min-h-[30px] rounded-md px-2 uppercase"
                style={
                  lang === code
                    ? { backgroundColor: "var(--vc-accent)", color: "var(--vc-accent-contrast)" }
                    : { color: "var(--vc-text-muted)" }
                }
              >
                {code}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!compact && (
            <button
              type="button"
              onClick={onOpenCompare}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium hover:opacity-90"
              style={{ borderColor: "var(--vc-border)", backgroundColor: "var(--vc-surface-elevated)" }}
            >
              <Scale className="h-3.5 w-3.5" aria-hidden="true" />
              Compare
            </button>
          )}

          {userControl ? (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold"
              style={{ borderColor: "var(--vc-accent)", color: "var(--vc-accent)" }}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Replay Tour
            </button>
          ) : (
            <button
              type="button"
              onClick={onTakeControl}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold"
              style={{ borderColor: "var(--vc-success)", color: "var(--vc-success)" }}
            >
              <Hand className="h-3.5 w-3.5" aria-hidden="true" />
              Take Control Now
            </button>
          )}

          <Link
            href="/signup?source=demo"
            className="inline-flex min-h-[38px] items-center rounded-lg px-3 text-xs font-semibold"
            style={{ backgroundColor: "var(--vc-accent)", color: "var(--vc-accent-contrast)" }}
          >
            {compact ? "Start Free" : "Start Free EU Workspace →"}
          </Link>
        </div>
      </div>
    </section>
  );
}
