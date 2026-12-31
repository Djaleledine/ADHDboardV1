"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CheckSquare,
  EyeOff,
  GripHorizontal,
  Smartphone,
  Square,
  ThumbsUp,
  Plus,
  Trash2,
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

const MODE_DISPLAY_LABELS: Record<DemoDirectorState["mode"], string> = {
  corporate: "Work view",
  focus: "Focus mode",
  meeting: "Call view",
};

function isPointsCalculator(card: DemoCardSeed): boolean {
  return (
    card.id.startsWith("pi-") ||
    card.body.toLowerCase().includes("pts") ||
    card.title.toLowerCase().includes("points") ||
    card.title.toLowerCase().includes("capacity")
  );
}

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
  const [dragOffsets, setDragOffsets] = useState<Record<string, { dx: number; dy: number }>>({});
  const [dragState, setDragState] = useState<{
    id: string;
    startX: number;
    startY: number;
    origDx: number;
    origDy: number;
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
    const target: DemoScenarioId =
      queryScenario && isDemoScenarioId(queryScenario) ? queryScenario : "all";
    const director = directorRef.current;
    if (director && director.getState().scenarioId !== target) {
      director.loadScenario(target);
      setDragOffsets({});
    }
  }, [queryScenario]);

  const handleTogglePlay = useCallback(() => directorRef.current?.togglePlay(), []);
  const handlePrevAct = useCallback(() => {
    setDragOffsets({});
    directorRef.current?.prevAct();
  }, []);
  const handleNextAct = useCallback(() => {
    setDragOffsets({});
    directorRef.current?.nextAct();
  }, []);
  const handleReset = useCallback(() => {
    setDragOffsets({});
    directorRef.current?.reset();
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (compareOpen) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }
      if (e.key === " " && !state.userControl) {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === "ArrowLeft" && !state.userControl && state.actIndex > 0) {
        e.preventDefault();
        handlePrevAct();
      } else if (e.key === "ArrowRight" && !state.userControl && state.actIndex < state.totalActs - 1) {
        e.preventDefault();
        handleNextAct();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [compareOpen, state.userControl, state.actIndex, state.totalActs, handleTogglePlay, handlePrevAct, handleNextAct]);

  const activeScenario = useMemo(
    () => getDemoScenario(state.scenarioId),
    [state.scenarioId]
  );

  function handleSelectScenario(id: DemoScenarioId) {
    setDragOffsets({});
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
      badge: "Your note",
    };
    directorRef.current?.addUserCard(card);
    setNewNoteText("");
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragState || !state.userControl) return;
    const nextDx = Math.max(-140, Math.min(140, Math.round(dragState.origDx + (e.clientX - dragState.startX))));
    const nextDy = Math.max(-70, Math.min(90, Math.round(dragState.origDy + (e.clientY - dragState.startY))));
    setDragOffsets((prev) => ({
      ...prev,
      [dragState.id]: { dx: nextDx, dy: nextDy },
    }));
  }

  function handlePointerUp() {
    if (dragState) setDragState(null);
  }

  function handleToggleChecklistItem(card: DemoCardSeed, itemId: string) {
    const item = card.items?.find((i) => i.id === itemId);
    const willBeDone = item ? !item.done : false;
    directorRef.current?.toggleCardItem(card.id, itemId);

    // Keep linked quote/points calculators responsive when ticking key items
    if (card.id === "tour-checklist" && itemId === "t2") {
      const calc = state.cards.find((c) => c.id === "tour-calc");
      if (calc && typeof calc.value === "number") {
        directorRef.current?.updateCard("tour-calc", {
          value: willBeDone ? 42400 : 48000,
          body: willBeDone
            ? "100 seats · Annual commitment applied"
            : "100 seats · Standard monthly rate",
          badge: "Updated live ✓",
        });
      }
    } else if (card.id === "sales-discovery" && itemId === "s2") {
      const calc = state.cards.find((c) => c.id === "sales-deal-calc");
      if (calc && typeof calc.value === "number") {
        directorRef.current?.updateCard("sales-deal-calc", {
          value: willBeDone ? 42400 : 48000,
          badge: "Updated live ✓",
        });
      }
    } else if (item?.text.toLowerCase().includes("de-scope")) {
      const burn = state.cards.find((c) => c.id === "pi-burn");
      if (burn && typeof burn.value === "number") {
        directorRef.current?.updateCard("pi-burn", {
          value: willBeDone ? Math.max(0, burn.value - 55) : burn.value + 55,
          badge: "Updated live ✓",
        });
      }
    }
  }

  const caption =
    state.currentAct.captions[state.lang] ?? state.currentAct.captions.en;
  const isFocusDimming = state.mode === "focus" && !state.userControl && state.highlightCardIds.length > 0;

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

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 pb-56 pt-4 sm:px-6 sm:pb-44">
        {/* Scenario header + contrast pill */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-extrabold tracking-tight sm:text-xl">
                {activeScenario.label}
              </h1>
              <span
                className="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                style={{
                  borderColor: "var(--vc-border-strong)",
                  color: "var(--vc-accent)",
                }}
              >
                {MODE_DISPLAY_LABELS[state.mode]}
              </span>
              {isFocusDimming && (
                <span
                  className="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                  style={{
                    backgroundColor: "color-mix(in srgb, var(--vc-accent) 14%, transparent)",
                    borderColor: "var(--vc-accent)",
                    color: "var(--vc-text)",
                  }}
                >
                  Distractions dimmed
                </span>
              )}
              {state.userControl && (
                <span
                  className="rounded-full border px-2.5 py-0.5 text-[11px] font-bold"
                  style={{
                    backgroundColor: "color-mix(in srgb, var(--vc-success) 16%, transparent)",
                    borderColor: "var(--vc-success)",
                    color: "var(--vc-success)",
                  }}
                >
                  Interactive Control
                </span>
              )}
            </div>
            <p className="mt-1 text-[13px] font-semibold" style={{ color: "var(--vc-text)" }}>
              {state.userControl
                ? `${activeScenario.tagline} (Press Enter to add a note)`
                : `Step ${state.actIndex + 1} of ${state.totalActs} (~${activeScenario.durationSec}s) · ${state.currentAct.title}`}
            </p>
            {!state.userControl && (
              <p className="mt-0.5 text-xs" style={{ color: "var(--vc-text-muted)" }}>
                {activeScenario.tagline}
              </p>
            )}
          </div>

          <div className="flex max-w-md flex-wrap items-start gap-2">
            <CompetitorCalloutPill
              label={state.currentAct.contrastPill.label}
              vsCompetitors={state.currentAct.contrastPill.vsCompetitors}
              detail={state.currentAct.contrastPill.detail}
            />
            <Link
              href={`/m/demo?scenario=${encodeURIComponent(state.scenarioId)}`}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium hover:opacity-85 lg:hidden"
              style={{
                backgroundColor: "var(--vc-surface)",
                borderColor: "var(--vc-border)",
                color: "var(--vc-text)",
              }}
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              Mobile demo
            </Link>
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
              placeholder="Write a quick note and press Enter…"
              value={newNoteText}
              onChange={(e) => setNewNoteText(e.target.value)}
              className="min-w-[200px] flex-1 rounded-lg border px-3 py-2 text-xs"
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
              Add card
            </button>
            <Link
              href="/room/sandbox-demo?template=connected-live-workflow"
              className="inline-flex min-h-[36px] items-center rounded-lg border px-3 text-xs font-semibold hover:opacity-90"
              style={{
                borderColor: "var(--vc-success)",
                color: "var(--vc-success)",
              }}
            >
              Open your own board →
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
              backgroundImage: "radial-gradient(var(--vc-dot) 1px, transparent 1px)",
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
                const isDimmed = isFocusDimming && !isHighlighted;
                const isPrivateCue = card.kind === "cue";
                const isUserCard = card.id.startsWith("user-");
                const votes = state.dotVotes[card.id] ?? 0;
                const offset = dragOffsets[card.id];
                const dragTransform =
                  offset && (offset.dx !== 0 || offset.dy !== 0)
                    ? `translate(${offset.dx}px, ${offset.dy}px)`
                    : undefined;
                const pointsMode = isPointsCalculator(card);

                return (
                  <article
                    key={card.id}
                    className={`flex flex-col rounded-xl border p-3.5 shadow-md transition-all duration-300 ${
                      isPrivateCue ? "border-dashed" : ""
                    }`}
                    style={{
                      backgroundColor: "var(--vc-surface)",
                      borderColor: isHighlighted
                        ? "var(--vc-accent)"
                        : isPrivateCue
                          ? "var(--vc-warning)"
                          : "var(--vc-border)",
                      boxShadow: isHighlighted
                        ? "0 0 0 2px color-mix(in srgb, var(--vc-accent) 45%, transparent)"
                        : undefined,
                      transform: dragTransform,
                      opacity: isDimmed ? 0.25 : 1,
                    }}
                  >
                    <div
                      onPointerDown={
                        state.userControl
                          ? (e) => {
                              if ((e.target as HTMLElement).closest("button")) return;
                              const curr = dragOffsets[card.id] ?? { dx: 0, dy: 0 };
                              setDragState({
                                id: card.id,
                                startX: e.clientX,
                                startY: e.clientY,
                                origDx: curr.dx,
                                origDy: curr.dy,
                              });
                            }
                          : undefined
                      }
                      className={`mb-1.5 flex items-start justify-between gap-2 ${
                        state.userControl
                          ? "cursor-grab touch-none select-none active:cursor-grabbing"
                          : ""
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        {state.userControl && (
                          <GripHorizontal
                            className="h-3.5 w-3.5 shrink-0 opacity-50"
                            aria-hidden="true"
                          />
                        )}
                        <h2 className="truncate text-[14px] font-bold tracking-tight">{card.title}</h2>
                      </div>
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
                            className="rounded border px-1.5 py-0.5 text-[10px] font-semibold"
                            style={{
                              borderColor: "var(--vc-border-strong)",
                              color: "var(--vc-text-muted)",
                            }}
                          >
                            {card.badge}
                          </span>
                        )}
                        {isUserCard && state.userControl && (
                          <button
                            type="button"
                            onClick={() => directorRef.current?.removeUserCard(card.id)}
                            aria-label={`Remove ${card.title}`}
                            className="rounded p-0.5 hover:opacity-75"
                            style={{ color: "var(--vc-danger)" }}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isPrivateCue && (
                      <div
                        className="mb-2 inline-flex w-fit items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                        style={{
                          backgroundColor: "color-mix(in srgb, var(--vc-warning) 14%, transparent)",
                          borderColor: "var(--vc-warning)",
                          color: "var(--vc-warning)",
                        }}
                      >
                        <EyeOff className="h-3 w-3" aria-hidden="true" />
                        Only you can see this
                      </div>
                    )}

                    <p className="text-[12px] leading-relaxed" style={{ color: "var(--vc-text-muted)" }}>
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
                        <div className="flex items-center justify-between gap-2 text-[13px] font-bold tabular-nums">
                          <span>{pointsMode ? "Story points" : "Annual quote"}</span>
                          <span style={{ color: "var(--vc-success)" }}>
                            {pointsMode
                              ? `${card.value.toLocaleString("en-IE")} pts`
                              : `€${card.value.toLocaleString("en-IE")}`}
                          </span>
                        </div>
                        {card.formula && (
                          <div
                            className="mt-1 font-mono text-[11px]"
                            style={{ color: "var(--vc-text-muted)" }}
                          >
                            = {card.formula}
                          </div>
                        )}
                        {state.userControl && (
                          <input
                            type="range"
                            min={pointsMode ? 0 : 10000}
                            max={pointsMode ? 800 : 250000}
                            step={pointsMode ? 5 : 5000}
                            aria-label={`Adjust ${card.title}`}
                            value={card.value}
                            onChange={(e) =>
                              directorRef.current?.updateCard(card.id, {
                                value: Number(e.target.value),
                              })
                            }
                            style={{ accentColor: "var(--vc-accent)" }}
                            className="mt-2 w-full cursor-pointer"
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
                              onClick={() => handleToggleChecklistItem(card, item.id)}
                              className="flex w-full items-start gap-2 text-left text-[12px] hover:opacity-85"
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
                        className="mt-2.5 overflow-x-auto rounded-lg border p-2 text-[11px] font-mono"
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
                      <p className="mt-2 text-[12px] font-semibold" style={{ color: "var(--vc-success)" }}>
                        Signed off by {card.approvedBy}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          </div>

          {state.mobileEvent && (
            <div className="hidden lg:flex lg:flex-col lg:items-center lg:justify-center lg:gap-2">
              <EmbeddedMobileFrame mobileEvent={state.mobileEvent} />
              <Link
                href={`/m/demo?scenario=${encodeURIComponent(state.scenarioId)}`}
                className="inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
                style={{ color: "var(--vc-accent)" }}
              >
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                Open mobile demo →
              </Link>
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
        onTogglePlay={handleTogglePlay}
        onPrevAct={handlePrevAct}
        onNextAct={handleNextAct}
        onSeekAct={(idx) => {
          setDragOffsets({});
          directorRef.current?.seekAct(idx);
        }}
        onToggleSpeed={() => directorRef.current?.setSpeed(state.speed === 1 ? 1.5 : 1)}
        onSelectLang={(lang) => directorRef.current?.setLang(lang)}
        onTakeControl={() => directorRef.current?.takeControl()}
        onReset={handleReset}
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
