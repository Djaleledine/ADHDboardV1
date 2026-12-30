"use client";

import React from "react";

export interface ScrollProgressRailProps {
  /** Normalized progress across all chapters [0..1] */
  progress01: number;
  activeChapter: number;
  onJumpToChapter: (index: number) => void;
}

const CHAPTER_LABELS = [
  "Hero — Spatial OS",
  "Rust/WASM Engine",
  "Reactive Arrows",
  "6-Card Full Suite",
  "Meeting Co-Pilot",
  "Offline & Mobile QR",
  "EU Workspace Hub",
] as const;

/**
 * Dual progress indicator:
 * 1. Top hairline progress bar powered by native CSS animation-timeline: scroll(root)
 *    with a zero-layout JS transform fallback for older browsers.
 * 2. Desktop right-edge vertical 7-dot chapter navigation rail.
 */
export function ScrollProgressRail({
  progress01,
  activeChapter,
  onJumpToChapter,
}: ScrollProgressRailProps) {
  return (
    <>
      {/* Top Scroll Progress Bar */}
      <div
        aria-hidden="true"
        className="fixed top-[52px] sm:top-[56px] left-0 right-0 z-[119] h-[2px] bg-transparent pointer-events-none"
      >
        <div
          className="vc-scroll-progress-fill h-full w-full origin-left bg-[var(--vc-accent)]"
          style={{ transform: `scaleX(${Math.max(0.015, Math.min(1, progress01))})` }}
        />
      </div>

      {/* Desktop Right-Edge 7-Dot Chapter Rail */}
      <nav
        aria-label="Scroll chapter navigation"
        className="hidden xl:flex fixed right-5 top-1/2 -translate-y-1/2 z-[115] flex-col items-end gap-2.5"
      >
        {CHAPTER_LABELS.map((label, idx) => {
          const isActive = activeChapter === idx;
          return (
            <button
              key={label}
              type="button"
              onClick={() => onJumpToChapter(idx)}
              aria-label={`Jump to chapter ${idx + 1}: ${label}`}
              aria-current={isActive ? "step" : undefined}
              title={label}
              className="group flex items-center gap-2.5 py-0.5 focus-visible:outline-none"
            >
              <span
                className={`text-[11px] font-medium transition-opacity duration-200 ${
                  isActive
                    ? "opacity-100 text-[var(--vc-text)]"
                    : "opacity-0 group-hover:opacity-90 text-[var(--vc-text-muted)]"
                }`}
              >
                {label}
              </span>
              <span
                className={`block rounded-full transition-all duration-200 ${
                  isActive
                    ? "h-2.5 w-2.5 bg-[var(--vc-accent)] shadow-[0_0_10px_rgba(56,189,248,0.65)]"
                    : "h-2 w-2 bg-[var(--vc-border-strong)] group-hover:bg-[var(--vc-text-muted)]"
                }`}
              />
            </button>
          );
        })}
      </nav>
    </>
  );
}
