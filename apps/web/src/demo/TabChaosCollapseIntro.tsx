"use client";

import React from "react";
import { Layers, Sparkles } from "lucide-react";

export interface TabChaosCollapseIntroProps {
  visible: boolean;
  progress: number;
  reducedMotion: boolean;
}

const FRAGMENTED_TABS = [
  { id: "miro", label: "Whiteboard Tab (Miro)", x: -240, y: -115, rotate: -9 },
  { id: "notion", label: "Docs & Wiki Tab (Notion)", x: 225, y: -108, rotate: 8 },
  { id: "excel", label: "ROI Sheet Tab (Excel)", x: -275, y: -10, rotate: 5 },
  { id: "pdf", label: "PDF Proposal Viewer", x: 265, y: 12, rotate: -6 },
  { id: "zoom", label: "Zoom + \"AI Notetaker Bot\"", x: -210, y: 108, rotate: -7 },
  { id: "slides", label: "Slide Battlecards Tab", x: 18, y: 128, rotate: 3 },
  { id: "tasks", label: "Task / Pomodoro App", x: 215, y: 104, rotate: 7 },
] as const;

export function TabChaosCollapseIntro(_props: TabChaosCollapseIntroProps) {
  return null;
}

function _LegacyTabChaosCollapseIntro({
  visible,
  progress,
  reducedMotion,
}: TabChaosCollapseIntroProps) {
  if (!visible) return null;

  const clamped = Math.max(0, Math.min(1, progress));
  const collapse = reducedMotion
    ? 1
    : Math.max(0, Math.min(1, (clamped - 0.12) / 0.65));
  const eased = 1 - Math.pow(1 - collapse, 3);

  return (
    <div
      className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden p-4"
      aria-label="Seven fragmented SaaS tabs collapsing into one VeloCanvas Spatial OS"
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at center, rgba(14,165,233,0.16), rgba(9,13,22,0.78) 70%)",
          opacity: reducedMotion ? 0.92 : 1 - eased * 0.25,
        }}
      />

      <div className="relative flex h-80 w-full max-w-2xl items-center justify-center">
        {FRAGMENTED_TABS.map((tab, idx) => {
          const scale = reducedMotion ? 0.72 : 1 - eased * 0.72;
          const opacity = reducedMotion ? 0.35 : Math.max(0, 1 - eased * 1.15);
          const tx = reducedMotion ? tab.x * 0.48 : tab.x * (1 - eased);
          const ty = reducedMotion ? tab.y * 0.48 : tab.y * (1 - eased);
          const rot = reducedMotion ? 0 : tab.rotate * (1 - eased);
          return (
            <div
              key={tab.id}
              className="absolute rounded-xl border px-3 py-2 text-xs font-semibold shadow-lg"
              style={{
                backgroundColor: "var(--vc-surface)",
                borderColor: "var(--vc-border-strong)",
                color: "var(--vc-text)",
                transform: `translate(${tx}px, ${ty}px) rotate(${rot}deg) scale(${scale})`,
                opacity,
                zIndex: 10 + idx,
              }}
            >
              <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-rose-400" aria-hidden="true" />
              {tab.label}
            </div>
          );
        })}

        <div
          className="relative z-30 flex flex-col items-center gap-2 rounded-2xl border px-6 py-5 text-center shadow-2xl"
          style={{
            backgroundColor: "var(--vc-surface)",
            borderColor: "var(--vc-accent)",
            transform: `scale(${reducedMotion ? 1 : 0.78 + eased * 0.24})`,
          }}
        >
          <span
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
            aria-hidden="true"
          >
            <Layers className="h-6 w-6" />
          </span>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--vc-accent)" }}>
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            7 Tabs → 1 Spatial OS
          </div>
          <p className="text-lg font-extrabold tracking-tight" style={{ color: "var(--vc-text)" }}>
            VeloCanvas
          </p>
          <p className="max-w-xs text-xs" style={{ color: "var(--vc-text-muted)" }}>
            Whiteboard, docs, ROI calculator, PDF, private call cues, slides, and Focus Mode in
            one EU-sovereign engine.
          </p>
        </div>
      </div>
    </div>
  );
}
