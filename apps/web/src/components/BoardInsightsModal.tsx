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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="board-insights-title"
        className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-slate-900/95 shadow-2xl overflow-hidden text-slate-100"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-sky-500/15 text-sky-400">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h2 id="board-insights-title" className="text-sm font-bold text-white">
                VeloCanvas — Board Insights
              </h2>
              <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <Cpu className="w-3 h-3 text-emerald-400" />
                Engine: {backend === "rust-wasm" ? "Rust/WASM Native" : backend}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Board Insights modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400">Cards / Edges</div>
              <div className="text-lg font-bold text-white mt-0.5">
                {analytics.node_count}{" "}
                <span className="text-xs font-normal text-slate-400">/ {analytics.edge_count}</span>
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400">Clusters (BFS)</div>
              <div className="text-lg font-bold text-sky-300 mt-0.5">{analytics.cluster_count}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-[11px] text-slate-400">Overlaps</div>
              <div
                className={`text-lg font-bold mt-0.5 ${
                  analytics.overlap_pair_count > 0 ? "text-amber-300" : "text-emerald-300"
                }`}
              >
                {analytics.overlap_pair_count}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5 text-violet-400" />
                Graph &amp; DAG Topology
              </span>
              {topo?.has_cycle ? (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300">
                  <AlertTriangle className="w-3 h-3" /> Cycle detected ({topo.cycle_node_ids.length} nodes)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
                  <CheckCircle2 className="w-3 h-3" /> Acyclic DAG (depth {topo?.max_depth ?? 0})
                </span>
              )}
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-400">
              <span>Unconnected cards: {analytics.orphan_node_count}</span>
              <span>Avg degree: {analytics.avg_degree.toFixed(2)}</span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">Task Velocity</span>
              <span className="font-mono text-sky-300">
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
              className="h-2 rounded-full bg-slate-800 overflow-hidden"
            >
              <div
                className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all"
                style={{ width: `${Math.round(analytics.completion_pct)}%` }}
              />
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-400">
              <span>High-priority open: {analytics.high_priority_open}</span>
              <span className={analytics.overdue_tasks > 0 ? "text-rose-300" : ""}>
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
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold text-amber-300 transition-colors"
            >
              <Layers className="w-3.5 h-3.5" />
              Resolve Overlaps (WASM)
            </button>
            <button
              type="button"
              disabled={readOnly}
              onClick={() => {
                onAutoOrganize();
                onClose();
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-xs font-semibold text-slate-950 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Auto-Organize DAG
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
