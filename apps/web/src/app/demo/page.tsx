"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CheckSquare,
  Plus,
  Square,
  ThumbsUp,
} from "lucide-react";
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
import { SimulatedPeersOverlay } from "@/demo/SimulatedPeersOverlay";
import { TabChaosCollapseIntro } from "@/demo/TabChaosCollapseIntro";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { DemoCardSeed, DemoDirectorState, DemoScenarioId } from "@/demo/types";

function InteractiveDemoCanvas() {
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
  const [dragState, setDragState] = useState<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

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
    if (!prefersReduced) {
      director.play();
    }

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
    router.replace(`/demo?scenario=${encodeURIComponent(id)}`, { scroll: false });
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

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragState || !state.userControl) return;
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    directorRef.current?.updateCard(dragState.id, {
      x: Math.max(8, Math.round(dragState.origX + dx)),
      y: Math.max(8, Math.round(dragState.origY + dy)),
    });
  }

  function handlePointerUp() {
    if (dragState) setDragState(null);
  }

  const caption =
    state.currentAct.captions[state.lang] ?? state.currentAct.captions.en;

  return (
    <div
      className="flex min-h-screen flex-col"
      style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text)" }}
    >
      <ScenarioSelectorBar
        scenarios={DEMO_SCENARIO_LIST}
        activeScenarioId={state.scenarioId}
        onSelectScenario={handleSelectScenario}
      />

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 pb-44 pt-4 sm:px-6">
        {/* Scenario header + contrast pill */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-extrabold tracking-tight sm:text-xl">
                {activeScenario.label}
              </h1>
              <span
                className="rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                style={{
                  borderColor: "var(--vc-border-strong)",
                  color: "var(--vc-accent)",
                }}
              >
                Mode: {state.mode}
              </span>
              {state.userControl && (
                <span
                  className="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase"
                  style={{
                    backgroundColor: "var(--vc-success)",
                    color: "#052e16",
                  }}
                >
                  Interactive Control
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs" style={{ color: "var(--vc-text-muted)" }}>
              {activeScenario.tagline}
            </p>
          </div>

          <div className="flex max-w-md items-start gap-2">
            <CompetitorCalloutPill
              label={state.currentAct.contrastPill.label}
              vsCompetitors={state.currentAct.contrastPill.vsCompetitors}
              detail={state.currentAct.contrastPill.detail}
            />
            <ThemeToggle />
          </div>
        </div>

        {/* User control quick-add bar */}
        {state.userControl && (
          <form
            onSubmit={handleAddNote}
            className="flex flex-wrap items-center gap-2 rounded-xl border p-2.5"
            style={{
              backgroundColor: "var(--vc-surface)",
              borderColor: "var(--vc-success)",
            }}
          >
            <input
              type="text"
              aria-label="Add a note card to this demo board"
              placeholder="Add your own note card directly onto the board…"
              value={newNoteText}
              onChange={(e) => setNewNoteText(e.target.value)}
              className="min-w-[220px] flex-1 rounded-lg border px-3 py-2 text-xs"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: "var(--vc-border)",
                color: "var(--vc-text)",
              }}
            />
            <button
              type="submit"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold"
              style={{
                backgroundColor: "var(--vc-accent)",
                color: "var(--vc-accent-contrast)",
              }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Card
            </button>
            <Link
              href="/signup?source=demo-save"
              className="inline-flex min-h-[36px] items-center rounded-lg border px-3 text-xs font-semibold"
              style={{
                borderColor: "var(--vc-success)",
                color: "var(--vc-success)",
              }}
            >
              Save Board &amp; Start Free EU Workspace →
            </Link>
          </form>
        )}

        {/* Spatial stage + optional Embedded Mobile Frame */}
        <div className="flex flex-1 flex-col gap-4 lg:flex-row">
          <div
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative min-h-[460px] flex-1 overflow-hidden rounded-2xl border p-4 shadow-inner sm:p-5"
            style={{
              backgroundColor: "var(--vc-canvas-bg)",
              borderColor: "var(--vc-border-strong)",
              backgroundImage:
                "radial-gradient(rgba(148,163,184,0.16) 1px, transparent 1px)",
              backgroundSize: "22px 22px",
            }}
          >
            <TabChaosCollapseIntro
              visible={state.showTabCollapse && !state.userControl}
              progress={state.actProgress}
              reducedMotion={state.reducedMotion}
            />

            <SimulatedPeersOverlay
              peers={state.userControl ? [] : state.peers}
              simulatedOffline={state.simulatedOffline}
              showNoBotBadge={state.showNoBotBadge}
              laserPoint={state.userControl ? null : state.laserPoint}
              reducedMotion={state.reducedMotion}
            />

            <div className="relative z-0 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {state.cards.map((card) => {
                const isHighlighted = state.highlightCardIds.includes(card.id);
                const votes = state.dotVotes[card.id] ?? 0;
                const dragOffset =
                  dragState?.id === card.id || card.id.startsWith("user-")
                    ? `translate(${Math.min(180, Math.max(-40, card.x - 40))}px, ${Math.min(120, Math.max(-20, card.y - 60))}px)`
                    : undefined;

                return (
                  <article
                    key={card.id}
                    className="flex flex-col rounded-xl border p-3.5 shadow-md transition-shadow"
                    style={{
                      backgroundColor: "var(--vc-surface)",
                      borderColor: isHighlighted ? "var(--vc-accent)" : "var(--vc-border)",
                      boxShadow: isHighlighted
                        ? "0 0 0 2px color-mix(in srgb, var(--vc-accent) 45%, transparent)"
                        : undefined,
                      transform: dragOffset,
                    }}
                  >
                    <div className="mb-1.5 flex items-start justify-between gap-2">
                      <h2 className="text-xs font-bold tracking-tight">{card.title}</h2>
                      <div className="flex shrink-0 items-center gap-1">
                        {votes > 0 && (
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold"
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
                            style={{
                              borderColor: "var(--vc-border-strong)",
                              color: "var(--vc-text-muted)",
                            }}
                          >
                            {card.badge}
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="text-[11px] leading-relaxed" style={{ color: "var(--vc-text-muted)" }}>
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
                            className="mt-2 w-full"
                          />
                        )}
                      </div>
                    )}

                    {card.items && card.items.length > 0 && (
                      <ul className="mt-2.5 space-y-1.5">
                        {card.items.map((item) => (
                          <li key={item.id}>
                            <button
                              type="button"
                              onClick={() => directorRef.current?.toggleCardItem(card.id, item.id)}
                              className="flex w-full items-start gap-2 text-left text-[11px] hover:opacity-85"
                            >
                              {item.done ? (
                                <CheckSquare
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                  style={{ color: "var(--vc-success)" }}
                                  aria-hidden="true"
                                />
                              ) : (
                                <Square
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                  style={{ color: "var(--vc-text-muted)" }}
                                  aria-hidden="true"
                                />
                              )}
                              <span className={item.done ? "line-through opacity-65" : ""}>
                                {item.text}
                              </span>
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

                    {state.userControl && (
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.currentTarget.setPointerCapture?.(e.pointerId);
                          setDragState({
                            id: card.id,
                            startX: e.clientX,
                            startY: e.clientY,
                            origX: card.x,
                            origY: card.y,
                          });
                        }}
                        className="mt-2.5 self-start rounded border px-2 py-0.5 text-[10px] font-medium hover:opacity-80"
                        style={{
                          borderColor: "var(--vc-border)",
                          color: "var(--vc-text-muted)",
                        }}
                      >
                        Drag card
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          </div>

          {state.mobileEvent && (
            <div className="hidden lg:flex lg:items-center">
              <EmbeddedMobileFrame mobileEvent={state.mobileEvent} />
            </div>
          )}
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
      />

      <CompetitorMatrixDrawer open={compareOpen} onClose={() => setCompareOpen(false)} />
    </div>
  );
}

export default function DemoPage() {
  return (
    <Suspense
      fallback={
        <main
          className="flex min-h-screen items-center justify-center text-sm"
          style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text-muted)" }}
        >
          Loading interactive VeloCanvas showcase…
        </main>
      }
    >
      <InteractiveDemoCanvas />
    </Suspense>
  );
}
