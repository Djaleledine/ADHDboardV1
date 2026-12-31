"use client";

import React, { useEffect } from "react";
import type { FrameNodeData } from "@velocanvas/sync";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

interface PresentationModeProps {
  frames: FrameNodeData[];
  currentIndex: number;
  stacked?: boolean;
  onChangeIndex: (index: number) => void;
  onExit: () => void;
}

export function PresentationMode({
  frames,
  currentIndex,
  stacked = false,
  onChangeIndex,
  onExit,
}: PresentationModeProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        onChangeIndex(Math.min(frames.length - 1, currentIndex + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        onChangeIndex(Math.max(0, currentIndex - 1));
      } else if (e.key === "Escape") {
        e.preventDefault();
        onExit();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [frames.length, currentIndex, onChangeIndex, onExit]);

  const current = frames[currentIndex];
  if (!current) return null;

  return (
    <div
      role="region"
      aria-label="Presentation controls"
      onPointerDown={(e) => e.stopPropagation()}
      style={{ borderColor: "color-mix(in srgb, var(--vc-accent) 40%, transparent)" }}
      className={`${
        stacked
          ? "pointer-events-auto"
          : "fixed bottom-6 left-1/2 -translate-x-1/2 z-[var(--vc-z-hud-dock)]"
      } flex items-center gap-3 px-4 py-2 rounded-full os-popover border shadow-2xl os-text-primary`}
    >
      <button
        type="button"
        aria-label="Previous frame"
        disabled={currentIndex <= 0}
        onClick={() => onChangeIndex(currentIndex - 1)}
        className="p-1.5 rounded-full hover:bg-[var(--vc-surface-hover)] disabled:opacity-30"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <div aria-live="polite" className="text-xs font-medium min-w-[160px] text-center">
        <span className="font-mono text-[var(--vc-accent)] mr-2">
          {currentIndex + 1} / {frames.length}
        </span>
        {current.title}
      </div>
      <button
        type="button"
        aria-label="Next frame"
        disabled={currentIndex >= frames.length - 1}
        onClick={() => onChangeIndex(currentIndex + 1)}
        className="p-1.5 rounded-full hover:bg-[var(--vc-surface-hover)] disabled:opacity-30"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
      <button
        type="button"
        aria-label="Exit presentation mode"
        onClick={onExit}
        className="ml-2 p-1.5 rounded-full bg-[var(--vc-surface-elevated)] hover:bg-rose-500/20 hover:text-[var(--vc-danger)]"
        title="Exit presentation (Esc)"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
