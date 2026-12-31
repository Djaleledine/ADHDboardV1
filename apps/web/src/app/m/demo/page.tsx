"use client";

import React, { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { HeroLiveBoard } from "@/components/marketing/HeroLiveBoard";
import { DEMO_SCENARIO_LIST, getDemoScenario, isDemoScenarioId } from "@/demo/scenarios";

function MobileDemoContent() {
  const searchParams = useSearchParams();
  const rawScenario = searchParams.get("scenario");
  const scenarioId = rawScenario && isDemoScenarioId(rawScenario) ? rawScenario : "all";
  const activeScenario = getDemoScenario(scenarioId);

  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text)" }}>
      <SiteHeader />
      <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-extrabold tracking-tight">
            {scenarioId === "all" ? "Drag Licences and watch the quote." : activeScenario.label}
          </h1>
          <p className="text-[14px]" style={{ color: "var(--vc-text-muted)" }}>
            {scenarioId === "all"
              ? "Every card updates live. Tap any slider or checkbox below to try it."
              : activeScenario.tagline}
          </p>
        </div>

        {/* Scenario quick switcher preserving ?scenario= */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
          role="navigation"
          aria-label="Demo scenarios"
        >
          {DEMO_SCENARIO_LIST.map((s) => {
            const active = s.id === scenarioId;
            return (
              <Link
                key={s.id}
                href={`/m/demo?scenario=${encodeURIComponent(s.id)}`}
                className="inline-flex min-h-[36px] shrink-0 items-center rounded-full border px-3 text-xs font-semibold"
                style={
                  active
                    ? {
                        backgroundColor: "var(--vc-accent)",
                        borderColor: "var(--vc-accent)",
                        color: "var(--vc-accent-contrast)",
                      }
                    : {
                        backgroundColor: "var(--vc-surface)",
                        borderColor: "var(--vc-border)",
                        color: "var(--vc-text-muted)",
                      }
                }
              >
                {s.shortLabel}
              </Link>
            );
          })}
        </div>

        <HeroLiveBoard compact showChecklist />

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <Link
            href="/room/sandbox-deal?template=connected-live-workflow"
            className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl px-4 text-[14px] font-semibold"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            Open this board
          </Link>
          <Link
            href="/signup?source=mobile-demo"
            className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl border px-4 text-[14px] font-semibold"
            style={{
              backgroundColor: "var(--vc-surface)",
              borderColor: "var(--vc-border-strong)",
              color: "var(--vc-text)",
            }}
          >
            Start free
          </Link>
        </div>
      </main>
    </div>
  );
}

export default function MobileDemoPage() {
  return (
    <Suspense
      fallback={
        <main
          className="flex min-h-screen items-center justify-center text-sm"
          style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text-muted)" }}
        >
          Loading mobile demo…
        </main>
      }
    >
      <MobileDemoContent />
    </Suspense>
  );
}
