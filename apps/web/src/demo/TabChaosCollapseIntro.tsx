"use client";

import React from "react";
import { ArrowRight } from "lucide-react";

export interface TabChaosCollapseIntroProps {
  visible: boolean;
  progress: number;
  reducedMotion: boolean;
}

const REPLACED_TOOLS = [
  "Whiteboard",
  "Notes",
  "Spreadsheet",
  "PDF viewer",
  "Call bot",
  "Slides",
  "Focus timer",
] as const;

export function TabChaosCollapseIntro({
  visible,
  progress,
  reducedMotion,
}: TabChaosCollapseIntroProps) {
  if (!visible) return null;

  const collapsedCount = reducedMotion
    ? REPLACED_TOOLS.length
    : Math.min(REPLACED_TOOLS.length, Math.floor(progress * (REPLACED_TOOLS.length + 1)));

  return (
    <div
      className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border px-3 py-2 text-xs"
      style={{
        backgroundColor: "var(--vc-surface-elevated)",
        borderColor: "var(--vc-border)",
        color: "var(--vc-text-muted)",
      }}
      aria-label="Seven separate apps unified into one board"
    >
      <div className="flex flex-wrap items-center gap-1">
        {REPLACED_TOOLS.map((tool, idx) => {
          const folded = idx < collapsedCount;
          return (
            <span
              key={tool}
              className="rounded-md border px-2 py-0.5 text-[11px] font-medium transition-all duration-300"
              style={{
                borderColor: "var(--vc-border)",
                backgroundColor: "var(--vc-surface)",
                opacity: folded ? 0.45 : 1,
                textDecoration: folded ? "line-through" : "none",
              }}
            >
              {tool}
            </span>
          );
        })}
      </div>
      <ArrowRight className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--vc-accent)" }} aria-hidden="true" />
      <span
        className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold"
        style={{
          backgroundColor: "var(--vc-accent)",
          color: "var(--vc-accent-contrast)",
        }}
      >
        1 calm board
      </span>
    </div>
  );
}
