"use client";

import React from "react";
import {
  BarChart3,
  CalendarRange,
  GitBranch,
  Network,
  SlidersHorizontal,
  Table2,
} from "lucide-react";
import type { SuiteSubMode } from "../engine/formations";

export interface SuiteShowcaseChapterProps {
  suiteMode: SuiteSubMode;
  onSuiteModeChange: (mode: SuiteSubMode) => void;
}

const SUITE_ITEMS: ReadonlyArray<{
  id: SuiteSubMode;
  label: string;
  desc: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "gantt", label: "Gantt", desc: "Dependency-aware timeline bars with drag rescheduling.", Icon: CalendarRange },
  { id: "table", label: "Table", desc: "Structured spreadsheets with formula cells and sorting.", Icon: Table2 },
  { id: "chart", label: "Chart", desc: "Live KPI bar and donut visuals synced to upstream nodes.", Icon: BarChart3 },
  { id: "slider", label: "Slider", desc: "Named numeric variables that steer pricing and scenarios.", Icon: SlidersHorizontal },
  { id: "mindmap", label: "Mind-Map", desc: "Auto-laid-out concept trees with instant branching.", Icon: Network },
  { id: "decision", label: "Decision", desc: "Traceable decision gates linking context to action items.", Icon: GitBranch },
];

export function SuiteShowcaseChapter({
  suiteMode,
  onSuiteModeChange,
}: SuiteShowcaseChapterProps) {
  const activeItem = SUITE_ITEMS.find((x) => x.id === suiteMode) ?? SUITE_ITEMS[0]!;

  return (
    <section
      id="chapter-3"
      data-chapter="3"
      aria-labelledby="suite-heading"
      className="vc-chapter"
    >
      <div className="vc-chapter-card">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-500">
          03 · 6-Card Operational Suite
        </p>

        <h2 id="suite-heading" className="vc-chapter-title">
          Every Tool, One Living Spatial Lattice
        </h2>

        <p className="text-sm sm:text-base text-[var(--vc-text-muted)] leading-relaxed">
          Stop gluing screenshots between five SaaS tabs. Select any capability chip below to morph the 3D sculpture into that card&apos;s live structure.
        </p>

        <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label="Interactive suite card preview">
          {SUITE_ITEMS.map(({ id, label, Icon }) => {
            const isActive = id === suiteMode;
            return (
              <button
                key={id}
                type="button"
                data-suite-chip={id}
                aria-pressed={isActive}
                onClick={() => onSuiteModeChange(id)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  isActive
                    ? "border-amber-400 bg-amber-500/15 text-[var(--vc-text)]"
                    : "border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text-muted)] hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3.5">
          <div className="text-sm font-bold text-[var(--vc-text)]">{activeItem.label} Card</div>
          <p className="mt-1 text-xs text-[var(--vc-text-muted)]">{activeItem.desc}</p>
        </div>
      </div>
    </section>
  );
}
