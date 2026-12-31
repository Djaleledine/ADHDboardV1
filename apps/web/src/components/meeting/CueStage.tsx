"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CallCueRule, CanvasNode } from "@velocanvas/sync";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  EyeOff,
  Lock,
  Pin,
  PinOff,
  Settings2,
  ToggleLeft,
  ToggleRight,
  X,
  Zap,
} from "lucide-react";
import { formatCallTime } from "../../meeting/call-clock";
import { useMeetingStore } from "../../stores/useMeetingStore";
import { renderSanitizedMarkdown } from "../../nodes/MarkdownNode";
import { useModeStore } from "../../stores/useModeStore";

export interface CueStageProps {
  nodes?: CanvasNode[];
  onFlyToNode?: (nodeId: string) => void;
  onOpenRuleEditor?: () => void;
  onOpenPopout?: () => void;
}

function getNodePreviewText(node: CanvasNode | undefined): string {
  if (!node) return "Target card is not currently on this board.";
  switch (node.type) {
    case "sticky":
      return node.text || "Empty sticky note.";
    case "markdown":
      return node.markdown || "Empty markdown note.";
    case "checklist":
      return node.items
        .slice(0, 6)
        .map((i) => `- ${i.done ? "[x]" : "[ ]"} ${i.text}`)
        .join("\n");
    case "code":
      return node.code || node.lastOutput || "";
    case "kanban":
      return node.columns
        .map((c) => `${c.title}: ${c.cards.length} card${c.cards.length === 1 ? "" : "s"}`)
        .join(" · ");
    case "pdf":
      return `${node.fileName} (page ${node.currentPage}/${node.pageCount})`;
    case "video":
      return `${node.fileName} (${node.bookmarks.length} bookmarks)`;
    case "miniapp":
      return `${node.appKind} mini-app`;
    case "frame":
      return `Presentation Frame ${node.order + 1}`;
    case "image":
      return node.caption || node.fileName || node.title || "Image card";
    case "gantt":
      return node.tasks.length > 0
        ? node.tasks.slice(0, 5).map((t) => `${t.title} (${t.progress}%)`).join("\n")
        : "Empty Gantt timeline.";
    case "table":
      return `${node.columns.length} cols · ${node.rows.length} rows`;
    case "chart":
      return `${node.chartKind.toUpperCase()} chart (${node.series.length} points)`;
    case "mindmap":
      return node.branches.length > 0
        ? node.branches.slice(0, 6).map((b) => b.text).join(" · ")
        : "Empty mind-map.";
    case "decision":
      return `[${node.status.toUpperCase()}] ${node.summary || node.title || "Decision gate"}`;
  }
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (ev: MediaQueryListEvent) => setReduced(ev.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/**
 * Animated floating Cue Stage rendered during Meeting Co-Pilot mode.
 * Uses GPU-composited `transform`/`opacity` animations (instant swap when Low-Power
 * or `prefers-reduced-motion` is active), numbered Quick Switcher (1-9, arrow keys,
 * mobile swipe), anti-interruption Up Next queue chip, and private-note masking.
 */
export function CueStage({
  nodes = [],
  onFlyToNode,
  onOpenRuleEditor,
  onOpenPopout,
}: CueStageProps) {
  const mode = useModeStore((s) => s.mode);
  const lowPower = useModeStore((s) => s.lowPower);
  const prefersReduced = usePrefersReducedMotion();
  const disableAnim = lowPower || prefersReduced;

  const rules = useMeetingStore((s) => s.rules);
  const privateRules = useMeetingStore((s) => s.privateRules);
  const activeCueId = useMeetingStore((s) => s.activeCueId);
  const pinnedCueId = useMeetingStore((s) => s.pinnedCueId);
  const autoSwitch = useMeetingStore((s) => s.autoSwitch);
  const upNextQueue = useMeetingStore((s) => s.upNextQueue);
  const popoutOpen = useMeetingStore((s) => s.popoutOpen);
  const selectCue = useMeetingStore((s) => s.selectCue);
  const pinCue = useMeetingStore((s) => s.pinCue);
  const snoozeCue = useMeetingStore((s) => s.snoozeCue);
  const dismissUpNext = useMeetingStore((s) => s.dismissUpNext);
  const setAutoSwitch = useMeetingStore((s) => s.setAutoSwitch);

  const [direction, setDirection] = useState<"next" | "prev">("next");
  const touchStartX = useRef<number | null>(null);
  const lastIndexRef = useRef<number>(0);

  const allRules: CallCueRule[] = useMemo(() => {
    const merged = [...rules, ...privateRules].filter((r) => r.enabled);
    merged.sort((a, b) => b.priority - a.priority || a.label.localeCompare(b.label));
    return merged;
  }, [rules, privateRules]);

  const activeIndex = useMemo(() => {
    if (allRules.length === 0) return -1;
    const found = allRules.findIndex((r) => r.id === activeCueId);
    return found >= 0 ? found : 0;
  }, [allRules, activeCueId]);

  const activeRule: CallCueRule | null = activeIndex >= 0 ? (allRules[activeIndex] ?? null) : null;
  const targetNode = useMemo(
    () => (activeRule ? nodes.find((n) => n.id === activeRule.targetNodeId) : undefined),
    [activeRule, nodes]
  );

  const nextUp = upNextQueue[0] ?? null;
  const isPinned = Boolean(activeRule && pinnedCueId === activeRule.id);

  const switchToIndex = useCallback(
    (idx: number) => {
      const target = allRules[idx];
      if (!target) return;
      setDirection(idx >= lastIndexRef.current ? "next" : "prev");
      lastIndexRef.current = idx;
      selectCue(target.id);
      if (target.targetNodeId && onFlyToNode) {
        onFlyToNode(target.targetNodeId);
      }
    },
    [allRules, selectCue, onFlyToNode]
  );

  const stepCue = useCallback(
    (delta: -1 | 1) => {
      if (allRules.length === 0) return;
      const base = activeIndex >= 0 ? activeIndex : 0;
      const nextIdx = (base + delta + allRules.length) % allRules.length;
      setDirection(delta > 0 ? "next" : "prev");
      lastIndexRef.current = nextIdx;
      const target = allRules[nextIdx];
      if (target) {
        selectCue(target.id);
        if (target.targetNodeId && onFlyToNode) {
          onFlyToNode(target.targetNodeId);
        }
      }
    },
    [allRules, activeIndex, selectCue, onFlyToNode]
  );

  // Keyboard shortcuts: 1-9 & ArrowLeft/ArrowRight when in meeting mode
  useEffect(() => {
    if (mode !== "meeting") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key >= "1" && e.key <= "9") {
        const idx = Number(e.key) - 1;
        if (idx < allRules.length) {
          e.preventDefault();
          switchToIndex(idx);
        }
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        stepCue(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        stepCue(1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, allRules.length, switchToIndex, stepCue]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const deltaX = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(deltaX) > 50) {
      stepCue(deltaX < 0 ? 1 : -1);
    }
  };

  const acceptUpNext = () => {
    if (!nextUp) return;
    selectCue(nextUp.ruleId);
    dismissUpNext(nextUp.ruleId);
    if (nextUp.targetNodeId && onFlyToNode) {
      onFlyToNode(nextUp.targetNodeId);
    }
  };

  if (mode !== "meeting") return null;

  const animClass = disableAnim
    ? ""
    : direction === "prev"
      ? "vc-cue-enter-prev"
      : "vc-cue-enter";

  const triggerBadge = activeRule
    ? activeRule.triggerType === "time" && activeRule.triggerAtSec !== null
      ? { icon: "time" as const, text: formatCallTime(activeRule.triggerAtSec) }
      : activeRule.phrases[0]
        ? { icon: "keyword" as const, text: `"${activeRule.phrases[0]}"` }
        : { icon: "keyword" as const, text: "Manual cue" }
    : null;

  return (
    <aside
      aria-label="Live call cues"
      data-testid="cue-stage"
      data-wheel-trap="true"
      data-animations={disableAnim ? "off" : "on"}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed bottom-12 right-4 z-[var(--vc-z-hud-dock)] w-[min(390px,calc(100vw-2rem))] flex flex-col gap-2 pointer-events-auto"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Screen-reader live region announcing cue transitions */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {activeRule
          ? activeRule.visibility === "private"
            ? `Active private cue: ${activeRule.label}. Open private cues window to view notes.`
            : `Active cue: ${activeRule.label}.`
          : "No active cue card."}
        {nextUp ? ` Up next: ${nextUp.label}.` : ""}
      </div>

      {/* Anti-interruption "Up Next" queue chip */}
      {nextUp && (
        <div
          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/50 text-[var(--vc-warning)] shadow-lg"
          role="status"
          data-testid="cue-up-next-chip"
        >
          <button
            type="button"
            onClick={acceptUpNext}
            className="flex items-center gap-2 text-xs font-semibold truncate text-left hover:opacity-85"
          >
            <Zap className="w-3.5 h-3.5 text-[var(--vc-warning)] shrink-0" aria-hidden="true" />
            <span className="truncate">Up Next: {nextUp.label}</span>
          </button>
          <button
            type="button"
            onClick={() => dismissUpNext(nextUp.ruleId)}
            aria-label={`Dismiss ${nextUp.label}`}
            className="p-0.5 rounded hover:bg-amber-400/20 text-[var(--vc-warning)] shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Active Cue Card */}
      <div className="os-glass rounded-2xl border shadow-2xl overflow-hidden">
        {/* Header controls */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[var(--vc-border)]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--vc-accent)] shrink-0">
              Live cues
            </span>
            {triggerBadge && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)] text-[10px] font-medium os-text-primary truncate">
                {triggerBadge.icon === "time" ? (
                  <Clock className="w-2.5 h-2.5 text-[var(--vc-accent)] shrink-0" aria-hidden="true" />
                ) : (
                  <Zap className="w-2.5 h-2.5 text-[var(--vc-warning)] shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{triggerBadge.text}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setAutoSwitch(!autoSwitch)}
              aria-pressed={autoSwitch}
              title={autoSwitch ? "Auto-switch ON (click to hold)" : "Auto-switch OFF (new cues queue)"}
              aria-label="Toggle auto-switch cues"
              className={`p-1 rounded-lg text-[11px] flex items-center gap-1 transition-colors ${
                autoSwitch
                  ? "text-emerald-400 bg-emerald-500/10"
                  : "os-text-muted hover:bg-[var(--vc-surface-hover)]"
              }`}
            >
              {autoSwitch ? (
                <ToggleRight className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ToggleLeft className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            {activeRule && (
              <>
                <button
                  type="button"
                  onClick={() => pinCue(isPinned ? null : activeRule.id)}
                  aria-pressed={isPinned}
                  title={isPinned ? "Unpin current cue" : "Pin cue to prevent interruption"}
                  aria-label={isPinned ? "Unpin cue" : "Pin cue"}
                  className={`p-1 rounded-lg transition-colors ${
                    isPinned
                      ? "bg-amber-500/20 text-amber-400"
                      : "os-text-muted hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)]"
                  }`}
                >
                  {isPinned ? (
                    <PinOff className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => snoozeCue(activeRule.id, 60_000)}
                  title="Snooze this cue for 60 seconds"
                  aria-label="Snooze cue for 60 seconds"
                  className="p-1 rounded-lg os-text-muted hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)] transition-colors"
                >
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </>
            )}

            {onOpenRuleEditor && (
              <button
                type="button"
                onClick={onOpenRuleEditor}
                title="Edit cue rules"
                aria-label="Edit cue rules"
                className="p-1 rounded-lg os-text-muted hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)] transition-colors"
              >
                <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Animated Card Body */}
        <div className="p-3.5 min-h-[112px]">
          {activeRule ? (
            <div key={activeRule.id} className={`space-y-2 ${animClass}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {activeRule.visibility === "private" && (
                      <Lock className="w-3 h-3 text-rose-400 shrink-0" aria-hidden="true" />
                    )}
                    <h3 className="text-sm font-bold os-text-primary truncate">{activeRule.label}</h3>
                  </div>
                  <div className="text-[11px] os-text-muted">
                    {activeRule.visibility === "private"
                      ? "Private battlecard (masked from shared canvas)"
                      : targetNode
                        ? `Linked card: ${targetNode.title || targetNode.type}`
                        : "Team cue rule"}
                  </div>
                </div>

                {activeRule.targetNodeId && onFlyToNode && (
                  <button
                    type="button"
                    onClick={() => onFlyToNode(activeRule.targetNodeId)}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-[var(--vc-accent)] text-[11px] font-medium"
                    title="Focus linked card on canvas"
                  >
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    Jump
                  </button>
                )}
              </div>

              {/* NEVER render privateNotes on the shared canvas stage */}
              {activeRule.visibility === "private" ? (
                <div
                  className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-2 text-xs text-rose-400"
                  data-testid="private-cue-masked"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <EyeOff className="w-4 h-4 shrink-0 text-rose-400" aria-hidden="true" />
                    <span className="truncate">
                      {popoutOpen
                        ? "Open in private cues window"
                        : "Hidden on shared screen — open private cues"}
                    </span>
                  </div>
                  {onOpenPopout && !popoutOpen && (
                    <button
                      type="button"
                      onClick={onOpenPopout}
                      className="shrink-0 px-2 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-400 text-[11px] font-semibold"
                    >
                      Pop Out
                    </button>
                  )}
                </div>
              ) : targetNode?.type === "code" ? (
                <pre
                  data-wheel-trap="true"
                  className="text-[13px] font-mono os-text-primary whitespace-pre-wrap leading-relaxed max-h-[160px] overflow-y-auto overscroll-contain p-2 rounded-lg bg-[var(--vc-surface-elevated)]"
                >
                  <code>{getNodePreviewText(targetNode)}</code>
                </pre>
              ) : (
                <div
                  data-wheel-trap="true"
                  className="text-[15px] os-text-primary leading-relaxed max-h-[180px] overflow-y-auto overscroll-contain [&_h1]:text-base [&_h1]:font-bold [&_h1]:mb-1 [&_h2]:text-[15px] [&_h2]:font-bold [&_h2]:mb-1 [&_h3]:text-[14px] [&_h3]:font-semibold [&_h3]:mb-0.5 [&_p]:my-1 [&_strong]:font-bold [&_ul]:list-disc [&_ul]:pl-4 [&_ul:has(.vc-md-checkbox)]:list-none [&_ul:has(.vc-md-checkbox)]:pl-0 [&_.vc-md-checkbox]:mr-1.5 [&_.vc-md-checkbox]:align-middle [&_.vc-md-checkbox]:accent-[var(--vc-accent)]"
                  dangerouslySetInnerHTML={{
                    __html: renderSanitizedMarkdown(getNodePreviewText(targetNode), true),
                  }}
                />
              )}
            </div>
          ) : (
            <div className="text-xs os-text-muted flex flex-col items-center justify-center py-4 text-center gap-2">
              <p>No active cue rules yet. Add rules manually or generate a deck from your agenda.</p>
              {onOpenRuleEditor && (
                <button
                  type="button"
                  onClick={onOpenRuleEditor}
                  className="px-3 py-1.5 rounded-lg bg-[var(--vc-accent)] hover:opacity-90 text-[var(--vc-accent-contrast)] text-xs font-semibold"
                >
                  Add Cue Rules
                </button>
              )}
            </div>
          )}
        </div>

        {/* Numbered Quick Switcher Dock (1-9 + prev/next) */}
        {allRules.length > 0 && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-[var(--vc-border)] bg-[var(--vc-surface-elevated)]">
            <button
              type="button"
              onClick={() => stepCue(-1)}
              aria-label="Previous cue"
              className="p-1 rounded-lg os-text-muted hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)]"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-1 overflow-x-auto" role="group" aria-label="Cue quick switcher">
              {allRules.slice(0, 9).map((rule, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={rule.id}
                    type="button"
                    onClick={() => switchToIndex(idx)}
                    title={`${idx + 1}: ${rule.label}`}
                    aria-label={`Switch to cue ${idx + 1}: ${rule.label}`}
                    aria-pressed={isActive}
                    className={`w-6 h-6 rounded-md text-[11px] font-bold transition-colors shrink-0 ${
                      isActive
                        ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                        : "bg-[var(--vc-surface)] text-[var(--vc-text-muted)] hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)]"
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => stepCue(1)}
              aria-label="Next cue"
              className="p-1 rounded-lg text-[var(--vc-text-muted)] hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)]"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
