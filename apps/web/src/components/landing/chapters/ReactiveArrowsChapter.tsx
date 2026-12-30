"use client";

import React from "react";
import { ArrowRight } from "lucide-react";

export interface ReactiveArrowsChapterProps {
  liveSeats: number;
  onLiveSeatsChange: (value: number) => void;
}

const HOURLY_RATE = 120;
const DISCOUNT = 0.15;

export function ReactiveArrowsChapter({
  liveSeats,
  onLiveSeatsChange,
}: ReactiveArrowsChapterProps) {
  const total = Math.round(liveSeats * HOURLY_RATE * (1 - DISCOUNT));
  const formattedTotal = new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(total);

  return (
    <section
      id="chapter-2"
      data-chapter="2"
      aria-labelledby="arrows-heading"
      className="vc-chapter"
    >
      <div className="vc-chapter-card">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-500">
          02 · Reactive Data-Flow Arrows
        </p>

        <h2 id="arrows-heading" className="vc-chapter-title">
          Drag One Slider. Recompute the Whole Board.
        </h2>

        <p className="text-sm sm:text-base text-[var(--vc-text-muted)] leading-relaxed">
          Connect sliders, tables, Gantt bars, and KPI charts with live formulas. Drag <code className="rounded bg-[var(--vc-surface-elevated)] px-1.5 py-0.5 text-xs text-[var(--vc-text)]">seats</code> below and watch both the DOM estimate and the 3D bar sculpture update together in real time.
        </p>

        <div className="rounded-2xl border border-[var(--vc-border-strong)] bg-[var(--vc-surface-elevated)] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="vc-live-seats-slider" className="text-xs font-semibold text-[var(--vc-text)]">
              seats <span className="text-[var(--vc-text-muted)] font-normal">(drag 50 → 100)</span>
            </label>
            <span
              id="vc-live-seats-value"
              className="rounded-lg bg-emerald-500/15 px-2.5 py-0.5 text-sm font-bold text-emerald-400 tabular-nums"
            >
              {liveSeats}
            </span>
          </div>

          <input
            id="vc-live-seats-slider"
            type="range"
            min={50}
            max={100}
            step={1}
            value={liveSeats}
            onChange={(e) => onLiveSeatsChange(Number(e.target.value))}
            className="w-full accent-emerald-400 cursor-pointer"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--vc-border)] pt-3 text-xs">
            <span className="font-mono text-[var(--vc-text-muted)]">
              seats * {HOURLY_RATE} * (1 - {DISCOUNT})
            </span>
            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--vc-text)]">
              <ArrowRight className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span id="vc-live-roi-output" className="text-base text-emerald-400 tabular-nums">
                {formattedTotal}
              </span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
