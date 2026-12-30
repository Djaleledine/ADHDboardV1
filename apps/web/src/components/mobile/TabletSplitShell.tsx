"use client";

import React, { useCallback, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  PenTool,
  Presentation,
  Sparkles,
  X,
} from "lucide-react";

export interface TabletSplitShellProps {
  title?: string;
  /** Optional left navigation rail content */
  leftRail?: React.ReactNode;
  /** Optional right-side live Cue Deck drawer content */
  cueDeck?: React.ReactNode;
  /** Callback invoked when stylus/pen pointer is detected vs finger touch (palm rejection) */
  onPointerModeChange?: (mode: "pen" | "touch") => void;
  /** Main canvas region */
  children: React.ReactNode;
}

/**
 * Adaptive 640px–1024px iPad / Galaxy Tab split workspace shell.
 * Features a collapsible left rail, side Cue Deck drawer, and Apple Pencil / S-Pen
 * palm rejection (`pointerType === "pen"` locks out stray palm/touch canvas pans).
 */
export function TabletSplitShell({
  title = "VeloCanvas Tablet",
  leftRail,
  cueDeck,
  onPointerModeChange,
  children,
}: TabletSplitShellProps) {
  const [railOpen, setRailOpen] = useState(true);
  const [cueDrawerOpen, setCueDrawerOpen] = useState(false);
  const [palmRejectionActive, setPalmRejectionActive] = useState(false);

  const handlePointerDownCapture = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.pointerType === "pen") {
        setPalmRejectionActive(true);
        onPointerModeChange?.("pen");
        return;
      }
      if (event.pointerType === "touch" && palmRejectionActive) {
        // Ignore stray palm/hand contact while Apple Pencil / S-Pen is actively drawing
        event.stopPropagation();
      }
    },
    [onPointerModeChange, palmRejectionActive],
  );

  const handleExitPenMode = useCallback(() => {
    setPalmRejectionActive(false);
    onPointerModeChange?.("touch");
  }, [onPointerModeChange]);

  return (
    <div
      className="vc-mobile-shell flex flex-col w-full overflow-hidden bg-[var(--vc-bg)] text-[var(--vc-text)]"
      onPointerDownCapture={handlePointerDownCapture}
    >
      {/* Compact Tablet Header */}
      <header className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--vc-border)] bg-[var(--vc-surface)]">
        <div className="flex items-center gap-2 min-w-0">
          {leftRail && (
            <button
              type="button"
              onClick={() => setRailOpen((prev) => !prev)}
              aria-label={railOpen ? "Collapse left rail" : "Expand left rail"}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
            >
              {railOpen ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          )}
          <span className="text-sm font-bold tracking-tight truncate">{title}</span>
          {palmRejectionActive && (
            <button
              type="button"
              onClick={handleExitPenMode}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-full border border-[var(--vc-accent)] bg-[var(--vc-surface-elevated)] px-2.5 text-[11px] font-semibold text-[var(--vc-accent)]"
              title="Stylus detected — palm touch ignored. Tap to allow touch panning."
            >
              <PenTool className="w-3 h-3" />
              <span>Palm Lock ON</span>
            </button>
          )}
        </div>

        {cueDeck && (
          <button
            type="button"
            onClick={() => setCueDrawerOpen((prev) => !prev)}
            aria-expanded={cueDrawerOpen}
            className={`min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-[var(--vc-radius-md)] border text-xs font-semibold ${
              cueDrawerOpen
                ? "border-[var(--vc-accent)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                : "border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)]"
            }`}
          >
            <Presentation className="w-4 h-4" />
            <span>Cue Deck</span>
          </button>
        )}
      </header>

      {/* Split Workspace Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {leftRail && railOpen && (
          <aside
            aria-label="Tablet tool rail"
            className="w-56 shrink-0 border-r border-[var(--vc-border)] bg-[var(--vc-surface)] overflow-y-auto p-3"
          >
            {leftRail}
          </aside>
        )}

        <main className="flex-1 min-w-0 min-h-0 relative overflow-hidden">
          {children}
        </main>

        {cueDeck && cueDrawerOpen && (
          <aside
            aria-label="Live Cue Deck drawer"
            className="w-80 max-w-[42vw] shrink-0 border-l border-[var(--vc-border-strong)] bg-[var(--vc-surface-popover)] flex flex-col overflow-hidden vc-animate-slide-right"
          >
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--vc-border)]">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5 text-[var(--vc-accent)]" />
                <span>Cue Deck</span>
              </div>
              <button
                type="button"
                onClick={() => setCueDrawerOpen(false)}
                aria-label="Close Cue Deck drawer"
                className="min-w-[44px] min-h-[44px] -mr-2 inline-flex items-center justify-center rounded-full text-[var(--vc-text-muted)] hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">{cueDeck}</div>
          </aside>
        )}
      </div>
    </div>
  );
}
