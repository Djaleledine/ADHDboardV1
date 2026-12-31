"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDown,
  CheckSquare,
  EyeOff,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipBack,
  SkipForward,
  Square,
  ThumbsUp,
  Trash2,
  WifiOff,
  CheckCircle2,
  Smartphone,
} from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { DemoDirector } from "@/demo/DemoDirector";
import { DEMO_SCENARIO_LIST, getDemoScenario, isDemoScenarioId } from "@/demo/scenarios";
import { formatCurrencyEUR } from "@/dataflow/errors";
import type {
  DemoCaptionLang,
  DemoCardSeed,
  DemoDirectorState,
  DemoScenarioId,
} from "@/demo/types";

const MODE_LABELS: Record<DemoDirectorState["mode"], string> = {
  corporate: "Work view",
  focus: "Focus mode",
  meeting: "Call view",
};

const LANG_OPTIONS: readonly DemoCaptionLang[] = ["en", "fr", "de"];

function isPointsCalculator(card: DemoCardSeed): boolean {
  return (
    card.id.startsWith("pi-") ||
    card.body.toLowerCase().includes("pts") ||
    card.title.toLowerCase().includes("points") ||
    card.title.toLowerCase().includes("capacity")
  );
}

function MobileDemoContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawScenario = searchParams.get("scenario");
  const queryScenario: DemoScenarioId =
    rawScenario && isDemoScenarioId(rawScenario) ? rawScenario : "all";

  const initialScenarioRef = useRef<DemoScenarioId>(queryScenario);
  const directorRef = useRef<DemoDirector | null>(null);
  const [newNoteText, setNewNoteText] = useState("");
  const [state, setState] = useState<DemoDirectorState>(() => {
    const temp = new DemoDirector(queryScenario);
    const snap = temp.getState();
    temp.destroy();
    return snap;
  });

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

  // Sync URL query param changes (browser back/forward or deep link)
  useEffect(() => {
    const director = directorRef.current;
    if (!director) return;
    if (director.getState().scenarioId !== queryScenario) {
      director.loadScenario(queryScenario);
      if (!director.getState().reducedMotion) {
        director.play();
      }
    }
  }, [queryScenario]);

  const activeScenario = getDemoScenario(state.scenarioId);
  const caption = state.currentAct.captions[state.lang] ?? state.currentAct.captions.en;
  const isFocusDimming =
    state.mode === "focus" && !state.userControl && state.highlightCardIds.length > 0;

  const handleSelectScenario = useCallback(
    (id: DemoScenarioId) => {
      const director = directorRef.current;
      if (director) {
        director.loadScenario(id);
        if (!director.getState().reducedMotion) {
          director.play();
        }
      }
      router.replace(`/m/demo?scenario=${encodeURIComponent(id)}`, { scroll: false });
    },
    [router],
  );

  const handleTogglePlay = useCallback(() => {
    directorRef.current?.togglePlay();
  }, []);

  const handlePrev = useCallback(() => {
    directorRef.current?.prevAct();
  }, []);

  const handleNext = useCallback(() => {
    directorRef.current?.nextAct();
  }, []);

  const handleReset = useCallback(() => {
    const director = directorRef.current;
    if (!director) return;
    director.reset();
    if (!director.getState().reducedMotion) {
      director.play();
    }
  }, []);

  const handleTakeControl = useCallback(() => {
    directorRef.current?.takeControl();
  }, []);

  const handleSetLang = useCallback((lang: DemoCaptionLang) => {
    directorRef.current?.setLang(lang);
  }, []);

  const handleAddNote = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = newNoteText.trim();
      if (!trimmed || !directorRef.current) return;
      directorRef.current.addUserCard({
        id: `user-${Date.now()}`,
        kind: "sticky",
        title: "Your note",
        body: trimmed,
        x: 0,
        y: 0,
      });
      setNewNoteText("");
    },
    [newNoteText],
  );

  const handleToggleItem = useCallback(
    (card: DemoCardSeed, itemId: string) => {
      const item = card.items?.find((it) => it.id === itemId);
      const willBeDone = item ? !item.done : false;
      directorRef.current?.toggleCardItem(card.id, itemId);

      // Live checklist -> calculator ripple matching desktop /demo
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
    },
    [state.cards],
  );

  const overallPct =
    state.totalActs > 0
      ? Math.min(100, ((state.actIndex + state.actProgress) / state.totalActs) * 100)
      : 0;

  return (
    <div
      className="flex min-h-screen flex-col"
      style={{ backgroundColor: "var(--vc-bg)", color: "var(--vc-text)" }}
    >
      <SiteHeader />

      <main className="mx-auto w-full max-w-lg flex-1 space-y-4 px-4 pb-44 pt-4">
        {/* Title & Status Chips */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
              style={{
                backgroundColor: state.userControl
                  ? "color-mix(in srgb, var(--vc-success) 14%, transparent)"
                  : "color-mix(in srgb, var(--vc-accent) 12%, transparent)",
                borderColor: state.userControl ? "var(--vc-success)" : "var(--vc-accent)",
                color: state.userControl ? "var(--vc-success)" : "var(--vc-accent)",
              }}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${state.playing ? "animate-pulse" : ""}`}
                style={{
                  backgroundColor: state.userControl ? "var(--vc-success)" : "var(--vc-accent)",
                }}
                aria-hidden="true"
              />
              {state.userControl
                ? "Your turn"
                : state.playing
                  ? "Playing live"
                  : "Paused"}
            </span>
            <span
              className="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
              style={{
                backgroundColor: "var(--vc-surface)",
                borderColor: "var(--vc-border)",
                color: "var(--vc-text-muted)",
              }}
            >
              {MODE_LABELS[state.mode]}
            </span>
            {state.simulatedOffline && (
              <span
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                style={{
                  backgroundColor: "color-mix(in srgb, var(--vc-warning) 16%, transparent)",
                  borderColor: "var(--vc-warning)",
                  color: "var(--vc-warning)",
                }}
              >
                <WifiOff className="h-3 w-3" aria-hidden="true" />
                Offline demo — still saving
              </span>
            )}
          </div>

          <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
            {activeScenario.label}
          </h1>
          <p className="text-[13px] font-medium" style={{ color: "var(--vc-text-muted)" }}>
            {state.userControl
              ? "Tap any slider, checkbox, or add your own note below."
              : `Step ${state.actIndex + 1} of ${state.totalActs} · ${state.currentAct.title}`}
          </p>
        </div>

        {/* Scenario Switcher — immediately switches & plays */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
          role="tablist"
          aria-label="Demo scenarios"
        >
          {DEMO_SCENARIO_LIST.map((s) => {
            const active = s.id === state.scenarioId;
            return (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectScenario(s.id)}
                className="inline-flex min-h-[40px] shrink-0 items-center rounded-full border px-3.5 text-xs font-semibold transition-colors"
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
              </button>
            );
          })}
        </div>

        {/* Live Caption Card */}
        <section
          aria-live="polite"
          className="rounded-2xl border p-3.5 shadow-sm"
          style={{
            backgroundColor: "var(--vc-surface)",
            borderColor: "var(--vc-border-strong)",
          }}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: "var(--vc-accent)" }}
            >
              {state.currentAct.contrastPill.label}
            </span>
            <div className="inline-flex items-center gap-1" role="group" aria-label="Caption language">
              {LANG_OPTIONS.map((lang) => {
                const active = state.lang === lang;
                return (
                  <button
                    key={lang}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSetLang(lang)}
                    className="min-h-[30px] rounded-md border px-2 text-[11px] font-bold uppercase transition-colors"
                    style={
                      active
                        ? {
                            backgroundColor: "color-mix(in srgb, var(--vc-accent) 16%, transparent)",
                            borderColor: "var(--vc-accent)",
                            color: "var(--vc-accent)",
                          }
                        : {
                            backgroundColor: "var(--vc-surface-elevated)",
                            borderColor: "var(--vc-border)",
                            color: "var(--vc-text-muted)",
                          }
                    }
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="text-[14px] leading-relaxed" style={{ color: "var(--vc-text)" }}>
            {state.userControl
              ? "Interactive mode unlocked — adjust sliders, tick tasks, or add notes to test the board yourself."
              : caption}
          </p>
        </section>

        {/* Quick Mobile Note Composer in Interactive Mode */}
        {state.userControl && (
          <form onSubmit={handleAddNote} className="flex items-center gap-2">
            <input
              type="text"
              value={newNoteText}
              onChange={(e) => setNewNoteText(e.target.value)}
              placeholder="Add a note to this board…"
              aria-label="Add a note"
              className="min-h-[44px] flex-1 rounded-xl border px-3 text-[14px] outline-none focus:ring-2"
              style={{
                backgroundColor: "var(--vc-surface)",
                borderColor: "var(--vc-border-strong)",
                color: "var(--vc-text)",
              }}
            />
            <button
              type="submit"
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl px-4 text-[13px] font-semibold"
              style={{
                backgroundColor: "var(--vc-accent)",
                color: "var(--vc-accent-contrast)",
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add
            </button>
          </form>
        )}

        {/* Active Scenario Cards Stack */}
        <section
          aria-label="Live scenario board cards"
          className="rounded-3xl border p-3.5"
          style={{
            backgroundColor: "var(--vc-canvas-bg)",
            borderColor: "var(--vc-border-strong)",
            backgroundImage: "radial-gradient(var(--vc-dot) 1px, transparent 1px)",
            backgroundSize: "18px 18px",
          }}
        >
          <div className="flex flex-col">
            {state.cards.map((card, idx) => {
              const isHighlighted = state.highlightCardIds.includes(card.id);
              const isDimmed = isFocusDimming && !isHighlighted;
              const isCue = card.kind === "cue";
              const isUserCard = card.id.startsWith("user-");
              const votes = state.dotVotes[card.id] ?? 0;
              const ptsCalc = isPointsCalculator(card);

              return (
                <React.Fragment key={card.id}>
                  <article
                    className={`rounded-2xl p-4 shadow-sm transition-all duration-300 ${
                      isCue ? "border-2 border-dashed" : "border"
                    }`}
                    style={{
                      backgroundColor: isCue
                        ? "color-mix(in srgb, var(--vc-warning) 10%, var(--vc-surface))"
                        : card.kind === "calculator"
                          ? "var(--vc-surface)"
                          : isUserCard
                            ? "var(--vc-input-card)"
                            : "var(--vc-surface)",
                      color: isUserCard ? "var(--vc-input-card-text)" : "var(--vc-text)",
                      borderColor: isHighlighted
                        ? "var(--vc-accent)"
                        : isCue
                          ? "var(--vc-warning)"
                          : "var(--vc-border-strong)",
                      opacity: isDimmed ? 0.35 : 1,
                      boxShadow: isHighlighted
                        ? "0 0 0 3px color-mix(in srgb, var(--vc-accent) 24%, transparent)"
                        : undefined,
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        {isCue && (
                          <div
                            className="mb-1 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide"
                            style={{ color: "var(--vc-warning)" }}
                          >
                            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                            Only you can see this
                          </div>
                        )}
                        <h2 className="text-[15px] font-bold leading-snug">{card.title}</h2>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {card.badge && (
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                            style={{
                              backgroundColor:
                                "color-mix(in srgb, var(--vc-accent) 14%, transparent)",
                              color: "var(--vc-accent)",
                            }}
                          >
                            {card.badge}
                          </span>
                        )}
                        {isUserCard && (
                          <button
                            type="button"
                            aria-label={`Delete note ${card.body}`}
                            onClick={() => directorRef.current?.removeUserCard(card.id)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:opacity-75"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {card.body && (
                      <p
                        className="mt-1.5 text-[13px] leading-relaxed whitespace-pre-line"
                        style={{
                          color: isUserCard
                            ? "var(--vc-input-card-text)"
                            : "var(--vc-text-muted)",
                        }}
                      >
                        {card.body}
                      </p>
                    )}

                    {/* Interactive Calculator Value & Slider */}
                    {card.kind === "calculator" && typeof card.value === "number" && (
                      <div className="mt-3 space-y-2.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-3xl font-extrabold tabular-nums tracking-tight">
                            {ptsCalc
                              ? `${card.value} pts`
                              : formatCurrencyEUR(card.value)}
                          </span>
                          {card.formula && (
                            <span
                              className="truncate rounded-md px-2 py-0.5 font-mono text-[11px]"
                              style={{
                                backgroundColor: "var(--vc-surface-elevated)",
                                color: "var(--vc-text-muted)",
                              }}
                            >
                              {card.formula}
                            </span>
                          )}
                        </div>
                        <input
                          type="range"
                          min={ptsCalc ? 0 : 10000}
                          max={ptsCalc ? 800 : 100000}
                          step={ptsCalc ? 5 : 1000}
                          value={card.value}
                          aria-label={`Adjust ${card.title}`}
                          onChange={(e) => {
                            directorRef.current?.updateCard(card.id, {
                              value: Number(e.target.value),
                              badge: "Updated live ✓",
                            });
                          }}
                          style={{ accentColor: "var(--vc-accent)" }}
                          className="h-4 w-full cursor-pointer"
                        />
                      </div>
                    )}

                    {/* Interactive Checklist Items */}
                    {card.items && card.items.length > 0 && (
                      <div className="mt-3 space-y-2">
                        {card.items.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleToggleItem(card, item.id)}
                            className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-[13px] transition-colors"
                            style={{
                              backgroundColor: "var(--vc-surface-elevated)",
                              borderColor: "var(--vc-border)",
                              color: item.done ? "var(--vc-text-muted)" : "var(--vc-text)",
                            }}
                          >
                            {item.done ? (
                              <CheckSquare
                                className="h-4 w-4 shrink-0"
                                style={{ color: "var(--vc-success)" }}
                                aria-hidden="true"
                              />
                            ) : (
                              <Square
                                className="h-4 w-4 shrink-0"
                                style={{ color: "var(--vc-text-muted)" }}
                                aria-hidden="true"
                              />
                            )}
                            <span className={item.done ? "line-through" : "font-medium"}>
                              {item.text}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Code Card Snippet */}
                    {card.kind === "code" && card.code && (
                      <pre
                        className="mt-3 overflow-x-auto rounded-xl border p-3 font-mono text-[12px] leading-relaxed"
                        style={{
                          backgroundColor: "var(--vc-surface-elevated)",
                          borderColor: "var(--vc-border)",
                          color: "var(--vc-text)",
                        }}
                      >
                        <code>{card.code}</code>
                      </pre>
                    )}

                    {/* Approval Stamp */}
                    {card.approvedBy && (
                      <div
                        className="mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold"
                        style={{
                          backgroundColor:
                            "color-mix(in srgb, var(--vc-success) 15%, transparent)",
                          color: "var(--vc-success)",
                        }}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Approved by {card.approvedBy}
                      </div>
                    )}

                    {/* Dot Voting Badge */}
                    {votes > 0 && (
                      <div
                        className="mt-3 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-bold"
                        style={{
                          backgroundColor:
                            "color-mix(in srgb, var(--vc-accent) 14%, transparent)",
                          borderColor: "var(--vc-accent)",
                          color: "var(--vc-accent)",
                        }}
                      >
                        <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                        {votes} votes
                      </div>
                    )}
                  </article>

                  {/* Downward Connector Between Cards */}
                  {idx < state.cards.length - 1 && (
                    <div className="flex justify-center py-1" aria-hidden="true">
                      <ArrowDown className="h-4 w-4 opacity-45" style={{ color: "var(--vc-accent)" }} />
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </section>

        {/* Mobile Event Preview Banner (links straight to /m/remote!) */}
        {state.mobileEvent && (
          <section
            className="flex items-center justify-between gap-3 rounded-2xl border p-3.5"
            style={{
              backgroundColor: "var(--vc-surface)",
              borderColor: "var(--vc-accent)",
            }}
          >
            <div className="min-w-0">
              <div
                className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider"
                style={{ color: "var(--vc-accent)" }}
              >
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                {state.mobileEvent.headline}
              </div>
              <p className="mt-0.5 text-[13px]" style={{ color: "var(--vc-text-muted)" }}>
                {state.mobileEvent.detail}
              </p>
            </div>
            <Link
              href="/m/remote"
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-xl px-3 text-xs font-semibold"
              style={{
                backgroundColor: "var(--vc-accent)",
                color: "var(--vc-accent-contrast)",
              }}
            >
              Try Remote
            </Link>
          </section>
        )}

        {/* Conversion CTAs */}
        <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
          <Link
            href={`/room/sandbox-${encodeURIComponent(state.scenarioId)}?template=connected-live-workflow`}
            className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl px-4 text-[14px] font-semibold"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            Open your own board
          </Link>
          <Link
            href={`/signup?source=mobile-demo-${encodeURIComponent(state.scenarioId)}`}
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

      {/* Fixed Thumb-Friendly Mobile Playback Dock */}
      <div
        role="region"
        aria-label="Mobile demo playback controls"
        className="fixed inset-x-0 bottom-0 z-30 border-t px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-xl shadow-2xl"
        style={{
          backgroundColor: "color-mix(in srgb, var(--vc-surface) 94%, transparent)",
          borderColor: "var(--vc-border-strong)",
        }}
      >
        <div className="mx-auto max-w-lg space-y-2">
          {/* Progress Bar + Step Counter */}
          <div className="flex items-center gap-2.5">
            <div
              className="h-1.5 flex-1 overflow-hidden rounded-full"
              style={{ backgroundColor: "var(--vc-surface-elevated)" }}
              aria-hidden="true"
            >
              <div
                className="h-full rounded-full transition-all duration-150"
                style={{
                  width: `${overallPct}%`,
                  backgroundColor: "var(--vc-accent)",
                }}
              />
            </div>
            <span
              className="shrink-0 font-mono text-[11px] font-semibold tabular-nums"
              style={{ color: "var(--vc-text-muted)" }}
            >
              {state.actIndex + 1}/{state.totalActs}
            </span>
          </div>

          {/* Primary Controls */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrev}
                disabled={state.userControl || state.actIndex <= 0}
                aria-label="Previous step"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl border disabled:opacity-40"
                style={{
                  backgroundColor: "var(--vc-surface-elevated)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text)",
                }}
              >
                <SkipBack className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleTogglePlay}
                disabled={state.userControl}
                aria-label={state.playing ? "Pause demo" : "Play demo"}
                className="inline-flex h-11 min-w-[92px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-[13px] font-semibold disabled:opacity-40"
                style={{
                  backgroundColor: "var(--vc-accent)",
                  color: "var(--vc-accent-contrast)",
                }}
              >
                {state.playing ? (
                  <>
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Play
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleNext}
                disabled={state.userControl || state.actIndex >= state.totalActs - 1}
                aria-label="Next step"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl border disabled:opacity-40"
                style={{
                  backgroundColor: "var(--vc-surface-elevated)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text)",
                }}
              >
                <SkipForward className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {state.userControl ? (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex h-11 items-center gap-1.5 rounded-xl border px-3.5 text-[13px] font-semibold"
                style={{
                  backgroundColor: "var(--vc-surface-elevated)",
                  borderColor: "var(--vc-border-strong)",
                  color: "var(--vc-text)",
                }}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Replay tour
              </button>
            ) : (
              <button
                type="button"
                onClick={handleTakeControl}
                className="inline-flex h-11 items-center gap-1.5 rounded-xl border px-3.5 text-[13px] font-semibold"
                style={{
                  backgroundColor: "var(--vc-surface-elevated)",
                  borderColor: "var(--vc-accent)",
                  color: "var(--vc-accent)",
                }}
              >
                Take control
              </button>
            )}
          </div>
        </div>
      </div>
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
