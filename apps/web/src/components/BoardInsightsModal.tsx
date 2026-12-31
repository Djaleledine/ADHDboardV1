"use client";

import React, { useRef } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  GitBranch,
  Layers,
  Sparkles,
  X,
} from "lucide-react";
import type { BoardAnalytics, BoardTopoResult } from "../workers/spatial-client";
import { useFocusTrap } from "../hooks/useFocusTrap";

export interface BoardInsightsModalProps {
  open: boolean;
  onClose: () => void;
  analytics: BoardAnalytics | null;
  topo: BoardTopoResult | null;
  backend?: "rust-wasm";
  readOnly?: boolean;
  onResolveOverlaps: () => void;
  onAutoOrganize: () => void;
}

export function BoardInsightsModal({
  open,
  onClose,
  analytics,
  topo,
  backend = "rust-wasm",
  readOnly = false,
  onResolveOverlaps,
  onAutoOrganize,
}: BoardInsightsModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(Boolean(open && analytics), dialogRef, onClose);

  if (!open || !analytics) return null;

  return (
    <div
      data-wheel-trap="true"
      className="fixed inset-0 z-[var(--vc-z-modal)] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="board-insights-title"
        className="w-full max-w-lg rounded-2xl border os-popover shadow-2xl overflow-hidden os-text-primary max-h-[85vh] flex flex-col"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--vc-border)]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-sky-500/15 text-[var(--vc-accent)]">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h2 id="board-insights-title" className="text-sm font-bold os-text-primary">
                VeloCanvas — Board Insights
              </h2>
              <p className="text-[11px] os-text-muted flex items-center gap-1.5">
                <Cpu className="w-3 h-3 text-emerald-400" />
                Engine: {backend === "rust-wasm" ? "Rust/WASM Native" : backend}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Board Insights modal"
            className="p-1.5 rounded-lg os-text-muted hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div data-wheel-trap="true" className="p-5 space-y-4 overflow-y-auto overscroll-contain">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3">
              <div className="text-[11px] os-text-muted">Cards / Edges</div>
              <div className="text-lg font-bold os-text-primary mt-0.5">
                {analytics.node_count}{" "}
                <span className="text-xs font-normal os-text-muted">/ {analytics.edge_count}</span>
              </div>
            </div>
            <div className="rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3">
              <div className="text-[11px] os-text-muted">Clusters (BFS)</div>
              <div className="text-lg font-bold text-[var(--vc-accent)] mt-0.5">{analytics.cluster_count}</div>
            </div>
            <div className="rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3">
              <div className="text-[11px] os-text-muted">Overlaps</div>
              <div
                className={`text-lg font-bold mt-0.5 ${
                  analytics.overlap_pair_count > 0 ? "text-amber-400" : "text-emerald-400"
                }`}
              >
                {analytics.overlap_pair_count}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold os-text-primary flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400" />
                Connections &amp; Flow
              </span>
              {topo?.has_cycle ? (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-[var(--vc-warning)]">
                  <AlertTriangle className="w-3 h-3" /> Loop detected ({topo.cycle_node_ids.length} cards)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-[var(--vc-success)]">
                  <CheckCircle2 className="w-3 h-3" /> Clean flow ({topo?.max_depth ?? 0} levels)
                </span>
              )}
            </div>
            <div className="flex items-center gap-4 text-[11px] os-text-muted">
              <span>Unconnected cards: {analytics.orphan_node_count}</span>
              <span>Avg links per card: {analytics.avg_degree.toFixed(2)}</span>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold os-text-primary">Task Progress</span>
              <span className="font-mono text-[var(--vc-accent)]">
                {analytics.completed_tasks}/{analytics.total_tasks} (
                {Math.round(analytics.completion_pct)}%)
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={Math.round(analytics.completion_pct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Board task completion"
              className="h-2 rounded-full bg-[var(--vc-surface-hover)] overflow-hidden"
            >
              <div
                className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all"
                style={{ width: `${Math.round(analytics.completion_pct)}%` }}
              />
            </div>
            <div className="flex items-center gap-4 text-[11px] os-text-muted">
              <span>High-priority open: {analytics.high_priority_open}</span>
              <span className={analytics.overdue_tasks > 0 ? "text-[var(--vc-danger)]" : ""}>
                Overdue: {analytics.overdue_tasks}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={readOnly}
              onClick={() => {
                onResolveOverlaps();
                onClose();
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl os-surface-btn border disabled:opacity-40 text-xs font-semibold text-[var(--vc-warning)] transition-colors"
            >
              <Layers className="w-3.5 h-3.5" />
              Separate overlaps
            </button>
            <button
              type="button"
              disabled={readOnly}
              onClick={() => {
                onAutoOrganize();
                onClose();
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[var(--vc-accent)] hover:opacity-90 disabled:opacity-40 text-xs font-semibold text-[var(--vc-accent-contrast)] transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Tidy up board
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
