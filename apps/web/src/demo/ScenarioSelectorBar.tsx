"use client";

import React, { useRef } from "react";
import Link from "next/link";
import { ArrowLeft, Sparkles } from "lucide-react";
import type { DemoScenarioConfig, DemoScenarioId } from "./types";

export interface ScenarioSelectorBarProps {
  scenarios: DemoScenarioConfig[];
  activeScenarioId: DemoScenarioId;
  onSelectScenario: (id: DemoScenarioId) => void;
  compact?: boolean;
}

export function ScenarioSelectorBar({
  scenarios,
  activeScenarioId,
  onSelectScenario,
  compact = false,
}: ScenarioSelectorBarProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function handleTabKeyDown(e: React.KeyboardEvent, idx: number) {
    if (scenarios.length === 0) return;
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % scenarios.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + scenarios.length) % scenarios.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = scenarios.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = scenarios[nextIdx];
      if (target) {
        onSelectScenario(target.id);
        tabRefs.current[nextIdx]?.focus();
      }
    }
  }

  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur"
      style={{
        backgroundColor: "var(--vc-surface-glass)",
        borderColor: "var(--vc-border)",
        color: "var(--vc-text)",
      }}
    >
      <div className="mx-auto flex max-w-7xl items-center gap-2.5 px-3 py-2.5 sm:gap-3 sm:px-5">
        <Link
          href="/"
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold hover:opacity-90"
          style={{
            backgroundColor: "var(--vc-surface-elevated)",
            borderColor: "var(--vc-border)",
          }}
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span className={compact ? "sr-only" : "hidden sm:inline"}>Home</span>
        </Link>

        {!compact && (
          <div className="hidden shrink-0 items-center gap-1.5 text-xs font-bold md:flex">
            <Sparkles className="h-3.5 w-3.5" style={{ color: "var(--vc-accent)" }} aria-hidden="true" />
            <span>Live Demo</span>
          </div>
        )}

        <div
          role="tablist"
          aria-label="Interactive demo scenarios"
          className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5"
        >
          {scenarios.map((scenario, idx) => {
            const active = scenario.id === activeScenarioId;
            return (
              <button
                key={scenario.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                onClick={() => onSelectScenario(scenario.id)}
                className="min-h-[34px] shrink-0 rounded-full border px-3 text-[11px] font-semibold transition"
                style={
                  active
                    ? {
                        backgroundColor: "var(--vc-accent)",
                        borderColor: "var(--vc-accent)",
                        color: "var(--vc-accent-contrast)",
                      }
                    : {
                        backgroundColor: "var(--vc-surface-elevated)",
                        borderColor: "var(--vc-border)",
                        color: "var(--vc-text-muted)",
                      }
                }
              >
                {compact ? scenario.shortLabel : scenario.label}
              </button>
            );
          })}
        </div>

        {!compact && (
          <Link
            href="/signup?source=demo"
            className="inline-flex min-h-[36px] shrink-0 items-center rounded-lg px-3 text-xs font-semibold sm:px-3.5"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            Start free
          </Link>
        )}
      </div>
    </header>
  );
}
