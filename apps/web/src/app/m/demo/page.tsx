"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckSquare, Plus, Square, ThumbsUp, Download } from "lucide-react";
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
import { TabChaosCollapseIntro } from "@/demo/TabChaosCollapseIntro";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { DemoCardSeed, DemoDirectorState, DemoScenarioId } from "@/demo/types";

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
  const [newNoteText, setNewNoteText] = useState("");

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

  function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    const text = newNoteText.trim();
    if (!text) return;
    const card: DemoCardSeed = {
      id: `user-${Date.now()}`,
      kind: "sticky",
      title: "Your Note",
      body: text,
      x: 40 + (state.cards.length % 5) * 44,
      y: 60 + (state.cards.length % 4) * 38,
      badge: "User Edit",
    };
    directorRef.current?.addUserCard(card);
    setNewNoteText("");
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
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate text-xs font-bold">{activeScenario.label}</p>
              {state.userControl && (
                <span
                  className="rounded-full px-2 py-0.5 text-[9px] font-bold uppercase"
                  style={{
                    backgroundColor: "var(--vc-success)",
                    color: "#052e16",
                  }}
                >
                  Interactive
                </span>
              )}
            </div>
            <p className="truncate text-[11px]" style={{ color: "var(--vc-text-muted)" }}>
              Installable /m PWA · Mode: {state.mode}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <ThemeToggle />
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
        </div>

        <CompetitorCalloutPill
          label={state.currentAct.contrastPill.label}
          vsCompetitors={state.currentAct.contrastPill.vsCompetitors}
          detail={state.currentAct.contrastPill.detail}
          compact
        />

        {state.userControl && (
          <form
            onSubmit={handleAddNote}
            className="flex flex-col gap-2 rounded-xl border p-2.5"
            style={{
              backgroundColor: "var(--vc-surface)",
              borderColor: "var(--vc-success)",
            }}
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                aria-label="Add a note card to this mobile demo board"
                placeholder="Add your own note card…"
                value={newNoteText}
                onChange={(e) => setNewNoteText(e.target.value)}
                className="min-h-[40px] min-w-0 flex-1 rounded-lg border px-3 py-1.5 text-xs"
                style={{
                  backgroundColor: "var(--vc-surface-elevated)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text)",
                }}
              />
              <button
                type="submit"
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-lg px-3 text-xs font-semibold"
                style={{
                  backgroundColor: "var(--vc-accent)",
                  color: "var(--vc-accent-contrast)",
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add
              </button>
            </div>
            <Link
              href="/signup?source=demo-save"
              className="inline-flex min-h-[40px] w-full items-center justify-center rounded-lg border px-3 text-xs font-semibold"
              style={{
                borderColor: "var(--vc-success)",
                color: "var(--vc-success)",
              }}
            >
              Save Board &amp; Start Free EU Workspace →
            </Link>
          </form>
        )}

        {state.mobileEvent && (
          <div className="flex justify-center">
            <EmbeddedMobileFrame mobileEvent={state.mobileEvent} />
          </div>
        )}

        <div className="relative min-h-[260px] overflow-hidden rounded-2xl border p-2.5" style={{ backgroundColor: "var(--vc-canvas-bg)", borderColor: "var(--vc-border-strong)" }}>
          <TabChaosCollapseIntro
            visible={state.showTabCollapse && !state.userControl}
            progress={state.actProgress}
            reducedMotion={state.reducedMotion}
          />

          <div className="relative z-0 space-y-2.5">
            {state.cards.map((card) => {
              const highlighted = state.highlightCardIds.includes(card.id);
              const votes = state.dotVotes[card.id] ?? 0;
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
                    <div className="flex shrink-0 items-center gap-1">
                      {votes > 0 && (
                        <span
                          className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                          style={{
                            backgroundColor: "var(--vc-accent)",
                            color: "var(--vc-accent-contrast)",
                          }}
                        >
                          <ThumbsUp className="h-2.5 w-2.5" aria-hidden="true" />
                          {votes}
                        </span>
                      )}
                      {card.badge && (
                        <span
                          className="rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase"
                          style={{ borderColor: "var(--vc-border)", color: "var(--vc-text-muted)" }}
                        >
                          {card.badge}
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed" style={{ color: "var(--vc-text-muted)" }}>
                    {card.body}
                  </p>

                  {card.kind === "calculator" && typeof card.value === "number" && (
                    <div
                      className="mt-2.5 rounded-lg border p-2.5"
                      style={{
                        backgroundColor: "var(--vc-surface-elevated)",
                        borderColor: "var(--vc-border)",
                      }}
                    >
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>Estimated Annual Value</span>
                        <span style={{ color: "var(--vc-success)" }}>
                          €{card.value.toLocaleString("en-IE")}
                        </span>
                      </div>
                      {state.userControl && (
                        <input
                          type="range"
                          min={10000}
                          max={250000}
                          step={5000}
                          aria-label={`Adjust ${card.title}`}
                          value={card.value}
                          onChange={(e) =>
                            directorRef.current?.updateCard(card.id, {
                              value: Number(e.target.value),
                            })
                          }
                          className="mt-2 w-full accent-sky-400"
                        />
                      )}
                    </div>
                  )}

                  {card.items && card.items.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {card.items.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => directorRef.current?.toggleCardItem(card.id, item.id)}
                            className="flex w-full min-h-[38px] items-center gap-2 text-left text-[11px]"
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

                  {card.code && (
                    <pre
                      className="mt-2.5 overflow-x-auto rounded-lg border p-2 text-[10px] font-mono"
                      style={{
                        backgroundColor: "#05070c",
                        borderColor: "var(--vc-border)",
                        color: "#bae6fd",
                      }}
                    >
                      <code>{card.code}</code>
                    </pre>
                  )}

                  {card.approvedBy && (
                    <p className="mt-2 text-[10px] font-semibold" style={{ color: "var(--vc-success)" }}>
                      Signed off by {card.approvedBy}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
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
