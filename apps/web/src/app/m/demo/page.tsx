"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, CheckSquare, Square } from "lucide-react";
import { CompetitorCalloutPill } from "@/demo/CompetitorCalloutPill";
import { CompetitorMatrixDrawer } from "@/demo/CompetitorMatrixDrawer";
import { DemoDirector } from "@/demo/DemoDirector";
import { DemoPlayerDock } from "@/demo/DemoPlayerDock";
import { EmbeddedMobileFrame } from "@/demo/EmbeddedMobileFrame";
import {
  DEMO_SCENARIO_LIST,
  getDemoScenario,
  isDemoScenarioId,
} from "@/demo/scenarios";
import { ScenarioSelectorBar } from "@/demo/ScenarioSelectorBar";
import type { DemoDirectorState, DemoScenarioId } from "@/demo/types";

function MobileDemoContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryScenario = searchParams.get("scenario");
  const initialScenario: DemoScenarioId =
    queryScenario && isDemoScenarioId(queryScenario) ? queryScenario : "all";

  const initialScenarioRef = useRef<DemoScenarioId>(initialScenario);
  const directorRef = useRef<DemoDirector | null>(null);
  const [state, setState] = useState<DemoDirectorState>(() => {
    const temp = new DemoDirector(initialScenario);
    const snap = temp.getState();
    temp.destroy();
    return snap;
  });
  const [compareOpen, setCompareOpen] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const director = new DemoDirector(initialScenarioRef.current, {
      reducedMotion: Boolean(prefersReduced),
      lang: "en",
    });
    directorRef.current = director;
    setState(director.getState());
    const unsub = director.subscribe((next) => setState(next));
    if (!prefersReduced) director.play();
    return () => {
      unsub();
      director.destroy();
      directorRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!queryScenario || !isDemoScenarioId(queryScenario)) return;
    const director = directorRef.current;
    if (director && director.getState().scenarioId !== queryScenario) {
      director.loadScenario(queryScenario);
    }
  }, [queryScenario]);

  const activeScenario = useMemo(
    () => getDemoScenario(state.scenarioId),
    [state.scenarioId]
  );

  function handleSelectScenario(id: DemoScenarioId) {
    directorRef.current?.loadScenario(id);
    router.replace(`/m/demo?scenario=${encodeURIComponent(id)}`, { scroll: false });
  }

  const caption =
    state.currentAct.captions[state.lang] ?? state.currentAct.captions.en;

  return (
    <div
      className="flex min-h-[100dvh] flex-col"
      style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text)" }}
    >
      <ScenarioSelectorBar
        scenarios={DEMO_SCENARIO_LIST}
        activeScenarioId={state.scenarioId}
        onSelectScenario={handleSelectScenario}
        compact
      />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3 px-3 pb-44 pt-3">
        <div
          className="flex items-center justify-between gap-2 rounded-xl border p-3"
          style={{
            backgroundColor: "var(--vc-surface)",
            borderColor: "var(--vc-accent)",
          }}
        >
          <div className="min-w-0">
            <p className="truncate text-xs font-bold">{activeScenario.label}</p>
            <p className="truncate text-[11px]" style={{ color: "var(--vc-text-muted)" }}>
              Installable /m PWA · Zero app store
            </p>
          </div>
          <Link
            href="/m"
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg px-3 text-[11px] font-semibold"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Install App
          </Link>
        </div>

        <CompetitorCalloutPill
          label={state.currentAct.contrastPill.label}
          vsCompetitors={state.currentAct.contrastPill.vsCompetitors}
          detail={state.currentAct.contrastPill.detail}
          compact
        />

        {state.mobileEvent && (
          <div className="flex justify-center">
            <EmbeddedMobileFrame mobileEvent={state.mobileEvent} />
          </div>
        )}

        <div className="space-y-2.5">
          {state.cards.slice(0, 6).map((card) => {
            const highlighted = state.highlightCardIds.includes(card.id);
            return (
              <article
                key={card.id}
                className="rounded-xl border p-3"
                style={{
                  backgroundColor: "var(--vc-surface)",
                  borderColor: highlighted ? "var(--vc-accent)" : "var(--vc-border)",
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-xs font-bold">{card.title}</h2>
                  {card.badge && (
                    <span
                      className="rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase"
                      style={{ borderColor: "var(--vc-border)", color: "var(--vc-text-muted)" }}
                    >
                      {card.badge}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed" style={{ color: "var(--vc-text-muted)" }}>
                  {card.body}
                </p>
                {card.items && card.items.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {card.items.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => directorRef.current?.toggleCardItem(card.id, item.id)}
                          className="flex w-full min-h-[36px] items-center gap-2 text-left text-[11px]"
                        >
                          {item.done ? (
                            <CheckSquare className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--vc-success)" }} aria-hidden="true" />
                          ) : (
                            <Square className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--vc-text-muted)" }} aria-hidden="true" />
                          )}
                          <span className={item.done ? "line-through opacity-65" : ""}>{item.text}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      </main>

      <DemoPlayerDock
        acts={activeScenario.acts}
        actIndex={state.actIndex}
        actProgress={state.actProgress}
        playing={state.playing}
        speed={state.speed}
        lang={state.lang}
        userControl={state.userControl}
        caption={caption}
        onTogglePlay={() => directorRef.current?.togglePlay()}
        onPrevAct={() => directorRef.current?.prevAct()}
        onNextAct={() => directorRef.current?.nextAct()}
        onSeekAct={(idx) => directorRef.current?.seekAct(idx)}
        onToggleSpeed={() => directorRef.current?.setSpeed(state.speed === 1 ? 1.5 : 1)}
        onSelectLang={(lang) => directorRef.current?.setLang(lang)}
        onTakeControl={() => directorRef.current?.takeControl()}
        onReset={() => directorRef.current?.reset()}
        onOpenCompare={() => setCompareOpen(true)}
        compact
      />

      <CompetitorMatrixDrawer open={compareOpen} onClose={() => setCompareOpen(false)} />
    </div>
  );
}

export default function MobileDemoPage() {
  return (
    <Suspense
      fallback={
        <main
          className="flex min-h-[100dvh] items-center justify-center text-xs"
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
