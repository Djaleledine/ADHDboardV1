"use client";

import React from "react";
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
  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur"
      style={{
        backgroundColor: "var(--vc-surface-glass)",
        borderColor: "var(--vc-border)",
        color: "var(--vc-text)",
      }}
    >
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-3 py-2.5 sm:px-5">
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
          {scenarios.map((scenario) => {
            const active = scenario.id === activeScenarioId;
            return (
              <button
                key={scenario.id}
                type="button"
                role="tab"
                aria-selected={active}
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
            className="hidden min-h-[36px] shrink-0 items-center rounded-lg px-3.5 text-xs font-semibold lg:inline-flex"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            Start Free EU Workspace
          </Link>
        )}
      </div>
    </header>
  );
}
