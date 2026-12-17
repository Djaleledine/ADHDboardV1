"use client";

import React from "react";
import type { ArrowHeadStyle, CanvasEdge, CanvasNode, EdgeAnimationStyle } from "@velocanvas/sync";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowLeftRight,
  ArrowUpDown,
  Copy,
  Frame,
  LayoutGrid,
  MoveHorizontal,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { AlignMode, DistributeAxis } from "../canvas/organize";

interface InspectorProps {
  selectedNodes: CanvasNode[];
  selectedEdge: CanvasEdge | null;
  onPatchNode: (id: string, patch: Partial<CanvasNode>) => void;
  onDeleteNodes: (ids: string[]) => void;
  onDuplicateNodes: (ids: string[]) => void;
  onAlign: (mode: AlignMode) => void;
  onDistribute: (axis: DistributeAxis) => void;
  onAutoArrange: () => void;
  onWrapInFrame: () => void;
  onBringToFront: (id: string) => void;
  onSendToBack: (id: string) => void;
  onUpdateEdge: (edge: CanvasEdge) => void;
  onDeleteEdge: (id: string) => void;
}

const STICKY_COLORS = ["#fde047", "#38bdf8", "#a78bfa", "#34d399", "#fb7185", "#fb923c"];
const ARROW_COLORS = ["#38bdf8", "#34d399", "#fbbf24", "#fb7185", "#a78bfa", "#94a3b8"];

const ANIM_OPTIONS: { id: EdgeAnimationStyle; label: string }[] = [
  { id: "none", label: "Static" },
  { id: "flow", label: "Flow" },
  { id: "pulse", label: "Pulse" },
  { id: "spark", label: "Spark" },
];

export function Inspector({
  selectedNodes,
  selectedEdge,
  onPatchNode,
  onDeleteNodes,
  onDuplicateNodes,
  onAlign,
  onDistribute,
  onAutoArrange,
  onWrapInFrame,
  onBringToFront,
  onSendToBack,
  onUpdateEdge,
  onDeleteEdge,
}: InspectorProps) {
  if (selectedNodes.length === 0 && !selectedEdge) return null;

  // Edge / Arrow Inspector
  if (selectedEdge && selectedNodes.length === 0) {
    const arrowHead: ArrowHeadStyle = selectedEdge.arrowHead ?? "end";
    const strokeWidth = selectedEdge.strokeWidth ?? 2;
    const animStyle: EdgeAnimationStyle =
      selectedEdge.animationStyle ?? (selectedEdge.animated ? "flow" : "none");

    return (
      <aside
        onPointerDown={(e) => e.stopPropagation()}
        className="fixed right-3 top-20 z-40 w-72 rounded-2xl bg-slate-900/95 backdrop-blur-xl border border-slate-700/80 shadow-2xl p-4 text-slate-200 space-y-3.5 vc-animate-slide-right"
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-white">
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
            Arrow Inspector
          </span>
          <button
            type="button"
            onClick={() => onDeleteEdge(selectedEdge.id)}
            className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-400"
            title="Delete arrow"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Label
          </label>
          <input
            type="text"
            value={selectedEdge.label}
            onChange={(e) => onUpdateEdge({ ...selectedEdge, label: e.target.value })}
            placeholder="e.g. depends on..."
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white outline-none focus:border-sky-500"
          />
        </div>

        {/* Over-the-line Animation */}
        <div className="space-y-1.5">
          <label className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <Sparkles className="w-3 h-3 text-violet-400" />
            Line Animation
          </label>
          <div className="grid grid-cols-4 gap-1">
            {ANIM_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onUpdateEdge({
                    ...selectedEdge,
                    animationStyle: opt.id,
                    animated: opt.id !== "none",
                  })
                }
                className={`py-1.5 rounded-lg text-[10px] font-semibold border transition-colors ${
                  animStyle === opt.id
                    ? "bg-violet-500/20 border-violet-400 text-violet-200"
                    : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Path Style
          </label>
          <div className="grid grid-cols-3 gap-1">
            {(["orthogonal", "curved", "straight"] as const).map((style) => (
              <button
                key={style}
                type="button"
                onClick={() => onUpdateEdge({ ...selectedEdge, style })}
                className={`py-1.5 rounded-lg text-[10px] font-semibold capitalize border ${
                  selectedEdge.style === style
                    ? "bg-sky-500/20 border-sky-400 text-sky-300"
                    : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                }`}
              >
                {style}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Arrowhead
          </label>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: "end", label: "End →" },
                { id: "both", label: "Both ↔" },
                { id: "none", label: "Line —" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateEdge({ ...selectedEdge, arrowHead: opt.id })}
                className={`py-1.5 rounded-lg text-[10px] font-semibold border ${
                  arrowHead === opt.id
                    ? "bg-sky-500/20 border-sky-400 text-sky-300"
                    : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onUpdateEdge({ ...selectedEdge, dashed: !selectedEdge.dashed })}
            className={`py-1.5 rounded-xl text-[11px] font-medium border ${
              selectedEdge.dashed
                ? "bg-sky-500/20 border-sky-400 text-sky-300"
                : "bg-slate-950 border-slate-800 text-slate-300"
            }`}
          >
            {selectedEdge.dashed ? "Dashed" : "Solid"}
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateEdge({
                ...selectedEdge,
                fromNodeId: selectedEdge.toNodeId,
                toNodeId: selectedEdge.fromNodeId,
                fromSide: selectedEdge.toSide,
                toSide: selectedEdge.fromSide,
              })
            }
            className="inline-flex items-center justify-center gap-1 py-1.5 rounded-xl text-[11px] font-medium bg-slate-950 border border-slate-800 text-slate-300 hover:text-white"
          >
            <ArrowLeftRight className="w-3 h-3" />
            Reverse
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Thickness
          </label>
          <div className="grid grid-cols-3 gap-1">
            {[2, 3, 4].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => onUpdateEdge({ ...selectedEdge, strokeWidth: w })}
                className={`py-1 rounded-lg text-[10px] font-mono border ${
                  strokeWidth === w
                    ? "bg-sky-500/20 border-sky-400 text-sky-300"
                    : "bg-slate-950 border-slate-800 text-slate-400"
                }`}
              >
                {w}px
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Color
          </label>
          <div className="flex items-center gap-2">
            {ARROW_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onUpdateEdge({ ...selectedEdge, color: c })}
                style={{ backgroundColor: c }}
                className={`w-5 h-5 rounded-full border-2 ${
                  selectedEdge.color === c ? "border-white scale-110" : "border-slate-900"
                }`}
              />
            ))}
          </div>
        </div>
      </aside>
    );
  }

  const primary = selectedNodes[0]!;
  const ids = selectedNodes.map((n) => n.id);

  return (
    <aside
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed right-3 top-20 z-40 w-72 rounded-2xl bg-slate-900/95 backdrop-blur-xl border border-slate-700/80 shadow-2xl p-4 text-slate-200 space-y-3.5 vc-animate-slide-right"
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-white">
          <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
          {selectedNodes.length === 1
            ? `${primary.type.toUpperCase()} Inspector`
            : `${selectedNodes.length} Selected`}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onDuplicateNodes(ids)}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white"
            title="Duplicate (Cmd/Ctrl+D)"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteNodes(ids)}
            className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-400"
            title="Delete selected"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Multi-Select Organize Tools */}
      {selectedNodes.length >= 2 && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Align
            </label>
            <div className="grid grid-cols-6 gap-1">
              {(
                [
                  { mode: "left", icon: AlignStartVertical, title: "Align Left" },
                  { mode: "center-x", icon: AlignCenterVertical, title: "Align Center X" },
                  { mode: "right", icon: AlignEndVertical, title: "Align Right" },
                  { mode: "top", icon: AlignStartHorizontal, title: "Align Top" },
                  { mode: "center-y", icon: AlignCenterHorizontal, title: "Align Middle Y" },
                  { mode: "bottom", icon: AlignEndHorizontal, title: "Align Bottom" },
                ] as const
              ).map(({ mode, icon: Icon, title }) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onAlign(mode)}
                  title={title}
                  className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 hover:border-sky-400 text-slate-300 hover:text-white flex items-center justify-center"
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              ))}
            </div>
          </div>

          {selectedNodes.length >= 3 && (
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Distribute Evenly
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onDistribute("horizontal")}
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-sky-400 text-[11px] text-slate-200"
                >
                  <MoveHorizontal className="w-3.5 h-3.5 text-sky-400" />
                  Horizontal
                </button>
                <button
                  type="button"
                  onClick={() => onDistribute("vertical")}
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-sky-400 text-[11px] text-slate-200"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 text-sky-400" />
                  Vertical
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={onAutoArrange}
              className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-[11px] font-semibold text-sky-300"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Rust DAG
            </button>
            <button
              type="button"
              onClick={onWrapInFrame}
              className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-[11px] font-semibold text-violet-300"
            >
              <Frame className="w-3.5 h-3.5" />
              Wrap Frame
            </button>
          </div>
        </div>
      )}

      {selectedNodes.length === 1 && (
        <>
          <div className="space-y-1.5">
            <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Title
            </label>
            <input
              type="text"
              value={primary.title}
              onChange={(e) => onPatchNode(primary.id, { title: e.target.value })}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white outline-none focus:border-sky-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] uppercase tracking-wider text-slate-400">X</label>
              <input
                type="number"
                value={Math.round(primary.x)}
                onChange={(e) => onPatchNode(primary.id, { x: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-wider text-slate-400">Y</label>
              <input
                type="number"
                value={Math.round(primary.y)}
                onChange={(e) => onPatchNode(primary.id, { y: Number(e.target.value) })}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-wider text-slate-400">Width</label>
              <input
                type="number"
                min={140}
                value={Math.round(primary.width)}
                onChange={(e) =>
                  onPatchNode(primary.id, { width: Math.max(140, Number(e.target.value)) })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-wider text-slate-400">Height</label>
              <input
                type="number"
                min={100}
                value={Math.round(primary.height)}
                onChange={(e) =>
                  onPatchNode(primary.id, { height: Math.max(100, Number(e.target.value)) })
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs font-mono"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Tags (comma separated)
            </label>
            <input
              type="text"
              value={primary.tags.join(", ")}
              onChange={(e) =>
                onPatchNode(primary.id, {
                  tags: e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 outline-none"
            />
          </div>

          {primary.type === "sticky" && (
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Color
              </label>
              <div className="flex items-center gap-2">
                {STICKY_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => onPatchNode(primary.id, { color: c })}
                    style={{ backgroundColor: c }}
                    className={`w-5 h-5 rounded-full border-2 ${
                      primary.color === c ? "border-white scale-110" : "border-slate-900"
                    }`}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => onBringToFront(primary.id)}
              className="py-1.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-sky-400 text-[11px] text-slate-300"
            >
              Bring Front
            </button>
            <button
              type="button"
              onClick={() => onSendToBack(primary.id)}
              className="py-1.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-sky-400 text-[11px] text-slate-300"
            >
              Send Back
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
