"use client";

import React from "react";
import type {
  ArrowHeadStyle,
  CanvasEdge,
  CanvasNode,
  ChartKind,
  DecisionStatus,
  EdgeAnimationStyle,
} from "@velocanvas/sync";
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
import { NODE_TYPE_LABELS, type AlignMode, type DistributeAxis } from "../canvas/organize";

export interface InspectorProps {
  selectedNodes: CanvasNode[];
  selectedEdge: CanvasEdge | null;
  readOnly?: boolean;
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
  readOnly = false,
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

  if (selectedEdge && selectedNodes.length === 0) {
    const arrowHead: ArrowHeadStyle = selectedEdge.arrowHead ?? "end";
    const strokeWidth = selectedEdge.strokeWidth ?? 2;
    const animStyle: EdgeAnimationStyle =
      selectedEdge.animationStyle ?? (selectedEdge.animated ? "flow" : "none");

    return (
      <aside
        role="region"
        aria-label="Arrow inspector"
        data-wheel-trap="true"
        onPointerDown={(e) => e.stopPropagation()}
        className="fixed right-3 top-[calc(var(--vc-topbar-h,64px)+0.75rem)] z-[var(--vc-z-drawer)] w-72 max-h-[calc(100vh-var(--vc-topbar-h,64px)-12rem)] overflow-y-auto overscroll-contain rounded-2xl os-popover backdrop-blur-xl border shadow-2xl p-4 os-text-primary space-y-3.5 vc-animate-slide-right"
      >
        <div className="flex items-center justify-between border-b border-[var(--vc-border)] pb-2.5">
          <span className="inline-flex items-center gap-2 text-xs font-semibold os-text-primary">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--vc-accent)]" aria-hidden="true" />
            Arrow Inspector
          </span>
          {!readOnly && (
            <button
              type="button"
              aria-label="Delete arrow"
              onClick={() => onDeleteEdge(selectedEdge.id)}
              className="p-1.5 rounded-lg hover:bg-rose-500/20 text-[var(--vc-danger)]"
              title="Delete arrow"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="edge-label-input" className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
            Label
          </label>
          <input
            id="edge-label-input"
            type="text"
            readOnly={readOnly}
            disabled={readOnly}
            value={selectedEdge.label}
            onChange={(e) => onUpdateEdge({ ...selectedEdge, label: e.target.value })}
            placeholder="e.g. depends on..."
            className="w-full bg-[var(--vc-surface)] border border-[var(--vc-border)] rounded-xl px-3 py-1.5 text-xs os-text-primary outline-none focus:border-[var(--vc-accent)] disabled:opacity-60"
          />
        </div>

        <div className="space-y-1.5">
          <label className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider os-text-muted">
            <Sparkles className="w-3 h-3 text-violet-400" aria-hidden="true" />
            Line Animation
          </label>
          <div className="grid grid-cols-4 gap-1" role="group" aria-label="Line animation">
            {ANIM_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={readOnly}
                aria-pressed={animStyle === opt.id}
                onClick={() =>
                  onUpdateEdge({
                    ...selectedEdge,
                    animationStyle: opt.id,
                    animated: opt.id !== "none",
                  })
                }
                className={`py-1.5 rounded-lg text-[10px] font-semibold border transition-colors disabled:opacity-50 ${
                  animStyle === opt.id
                    ? "bg-violet-500/20 border-violet-400 text-violet-400"
                    : "bg-[var(--vc-surface)] border-[var(--vc-border)] os-text-muted hover:text-[var(--vc-text)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
            Path Style
          </label>
          <div className="grid grid-cols-3 gap-1" role="group" aria-label="Path style">
            {(["orthogonal", "curved", "straight"] as const).map((style) => (
              <button
                key={style}
                type="button"
                disabled={readOnly}
                aria-pressed={selectedEdge.style === style}
                onClick={() => onUpdateEdge({ ...selectedEdge, style })}
                className={`py-1.5 rounded-lg text-[10px] font-semibold capitalize border disabled:opacity-50 ${
                  selectedEdge.style === style
                    ? "bg-sky-500/20 border-[var(--vc-accent)] text-[var(--vc-accent)]"
                    : "bg-[var(--vc-surface)] border-[var(--vc-border)] os-text-muted hover:text-[var(--vc-text)]"
                }`}
              >
                {style}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
            Arrowhead
          </label>
          <div className="grid grid-cols-3 gap-1" role="group" aria-label="Arrowhead style">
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
                disabled={readOnly}
                aria-pressed={arrowHead === opt.id}
                onClick={() => onUpdateEdge({ ...selectedEdge, arrowHead: opt.id })}
                className={`py-1.5 rounded-lg text-[10px] font-semibold border disabled:opacity-50 ${
                  arrowHead === opt.id
                    ? "bg-sky-500/20 border-[var(--vc-accent)] text-[var(--vc-accent)]"
                    : "bg-[var(--vc-surface)] border-[var(--vc-border)] os-text-muted hover:text-[var(--vc-text)]"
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
            disabled={readOnly}
            aria-pressed={selectedEdge.dashed}
            onClick={() => onUpdateEdge({ ...selectedEdge, dashed: !selectedEdge.dashed })}
            className={`py-1.5 rounded-xl text-[11px] font-medium border disabled:opacity-50 ${
              selectedEdge.dashed
                ? "bg-sky-500/20 border-[var(--vc-accent)] text-[var(--vc-accent)]"
                : "bg-[var(--vc-surface)] border-[var(--vc-border)] os-text-primary"
            }`}
          >
            {selectedEdge.dashed ? "Dashed" : "Solid"}
          </button>
          <button
            type="button"
            disabled={readOnly}
            onClick={() =>
              onUpdateEdge({
                ...selectedEdge,
                fromNodeId: selectedEdge.toNodeId,
                toNodeId: selectedEdge.fromNodeId,
                fromSide: selectedEdge.toSide,
                toSide: selectedEdge.fromSide,
              })
            }
            className="inline-flex items-center justify-center gap-1 py-1.5 rounded-xl text-[11px] font-medium bg-[var(--vc-surface)] border border-[var(--vc-border)] os-text-primary hover:bg-[var(--vc-surface-hover)] disabled:opacity-50"
          >
            <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
            Reverse
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
            Thickness
          </label>
          <div className="grid grid-cols-3 gap-1" role="group" aria-label="Arrow thickness">
            {[2, 3, 4].map((w) => (
              <button
                key={w}
                type="button"
                disabled={readOnly}
                aria-pressed={strokeWidth === w}
                onClick={() => onUpdateEdge({ ...selectedEdge, strokeWidth: w })}
                className={`py-1 rounded-lg text-[10px] font-mono border disabled:opacity-50 ${
                  strokeWidth === w
                    ? "bg-sky-500/20 border-[var(--vc-accent)] text-[var(--vc-accent)]"
                    : "bg-[var(--vc-surface)] border-[var(--vc-border)] os-text-muted"
                }`}
              >
                {w}px
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
            Color
          </label>
          <div className="flex items-center gap-2" role="group" aria-label="Arrow color">
            {ARROW_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                disabled={readOnly}
                aria-pressed={selectedEdge.color === c}
                aria-label={`Set arrow color ${c}`}
                onClick={() => onUpdateEdge({ ...selectedEdge, color: c })}
                style={{ backgroundColor: c }}
                className={`w-5 h-5 rounded-full border-2 disabled:opacity-50 ${
                  selectedEdge.color === c ? "border-[var(--vc-text)] scale-110" : "border-[var(--vc-border)]"
                }`}
              />
            ))}
          </div>
        </div>

        {(selectedEdge.bindings?.length ?? 0) > 0 && (
          <div className="pt-2 border-t border-[var(--vc-border)] flex items-center justify-between text-[11px]">
            <span className="os-text-muted">Live bindings</span>
            <span className="font-mono font-semibold text-[var(--vc-accent)]">
              {selectedEdge.bindings!.length} active
            </span>
          </div>
        )}
      </aside>
    );
  }

  const primary = selectedNodes[0]!;
  const ids = selectedNodes.map((n) => n.id);

  return (
    <aside
      role="region"
      aria-label="Selection inspector"
      data-wheel-trap="true"
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed right-3 top-[calc(var(--vc-topbar-h,64px)+0.75rem)] z-[var(--vc-z-drawer)] w-72 max-h-[calc(100vh-var(--vc-topbar-h,64px)-12rem)] overflow-y-auto overscroll-contain rounded-2xl os-popover backdrop-blur-xl border shadow-2xl p-4 os-text-primary space-y-3.5 vc-animate-slide-right"
    >
      <div className="flex items-center justify-between border-b border-[var(--vc-border)] pb-2.5">
        <span className="inline-flex items-center gap-2 text-xs font-semibold os-text-primary">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--vc-accent)]" aria-hidden="true" />
          {selectedNodes.length === 1
            ? `${NODE_TYPE_LABELS[primary.type] ?? primary.type.toUpperCase()} Inspector`
            : `${selectedNodes.length} Selected`}
        </span>
        {!readOnly && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Duplicate selected cards"
              onClick={() => onDuplicateNodes(ids)}
              className="p-1.5 rounded-lg hover:bg-[var(--vc-surface-hover)] os-text-muted hover:text-[var(--vc-text)]"
              title="Duplicate (Cmd/Ctrl+D)"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Delete selected cards"
              onClick={() => onDeleteNodes(ids)}
              className="p-1.5 rounded-lg hover:bg-rose-500/20 text-[var(--vc-danger)]"
              title="Delete selected"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {selectedNodes.length >= 2 && !readOnly && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
              Align
            </label>
            <div className="grid grid-cols-6 gap-1" role="group" aria-label="Align selected nodes">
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
                  aria-label={title}
                  onClick={() => onAlign(mode)}
                  title={title}
                  className="p-1.5 rounded-lg bg-[var(--vc-surface)] border border-[var(--vc-border)] hover:border-[var(--vc-accent)] os-text-muted hover:text-[var(--vc-text)] flex items-center justify-center"
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              ))}
            </div>
          </div>

          {selectedNodes.length >= 3 && (
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
                Distribute Evenly
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onDistribute("horizontal")}
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded-xl bg-[var(--vc-surface)] border border-[var(--vc-border)] hover:border-[var(--vc-accent)] text-[11px] os-text-primary"
                >
                  <MoveHorizontal className="w-3.5 h-3.5 text-[var(--vc-accent)]" aria-hidden="true" />
                  Horizontal
                </button>
                <button
                  type="button"
                  onClick={() => onDistribute("vertical")}
                  className="inline-flex items-center justify-center gap-1 py-1.5 rounded-xl bg-[var(--vc-surface)] border border-[var(--vc-border)] hover:border-[var(--vc-accent)] text-[11px] os-text-primary"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 text-[var(--vc-accent)]" aria-hidden="true" />
                  Vertical
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={onAutoArrange}
              className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-[11px] font-semibold text-[var(--vc-accent)]"
            >
              <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
              WASM DAG
            </button>
            <button
              type="button"
              onClick={onWrapInFrame}
              className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-[11px] font-semibold text-violet-400"
            >
              <Frame className="w-3.5 h-3.5" aria-hidden="true" />
              Wrap Frame
            </button>
          </div>
        </div>
      )}

      {selectedNodes.length === 1 && (
        <>
          <div className="space-y-1.5">
            <label htmlFor="node-title-input" className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
              Title
            </label>
            <input
              id="node-title-input"
              type="text"
              readOnly={readOnly}
              disabled={readOnly}
              value={primary.title}
              onChange={(e) => onPatchNode(primary.id, { title: e.target.value })}
              className="w-full bg-[var(--vc-surface)] border border-[var(--vc-border)] rounded-xl px-3 py-1.5 text-xs os-text-primary outline-none focus:border-[var(--vc-accent)] disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="node-x-input" className="text-[10px] uppercase tracking-wider os-text-muted">
                X
              </label>
              <input
                id="node-x-input"
                type="number"
                readOnly={readOnly}
                disabled={readOnly}
                value={Math.round(primary.x)}
                onChange={(e) => onPatchNode(primary.id, { x: Number(e.target.value) })}
                className="w-full bg-[var(--vc-surface)] border border-[var(--vc-border)] rounded-lg px-2 py-1 text-xs font-mono os-text-primary disabled:opacity-60"
              />
            </div>
            <div>
              <label htmlFor="node-y-input" className="text-[10px] uppercase tracking-wider os-text-muted">
                Y
              </label>
              <input
                id="node-y-input"
                type="number"
                readOnly={readOnly}
                disabled={readOnly}
                value={Math.round(primary.y)}
                onChange={(e) => onPatchNode(primary.id, { y: Number(e.target.value) })}
                className="w-full bg-[var(--vc-surface)] border border-[var(--vc-border)] rounded-lg px-2 py-1 text-xs font-mono os-text-primary disabled:opacity-60"
              />
            </div>
            <div>
              <label htmlFor="node-w-input" className="text-[10px] uppercase tracking-wider os-text-muted">
                Width
              </label>
              <input
                id="node-w-input"
                type="number"
                min={140}
                readOnly={readOnly}
                disabled={readOnly}
                value={Math.round(primary.width)}
                onChange={(e) =>
                  onPatchNode(primary.id, { width: Math.max(140, Number(e.target.value)) })
                }
                className="w-full bg-[var(--vc-surface)] border border-[var(--vc-border)] rounded-lg px-2 py-1 text-xs font-mono os-text-primary disabled:opacity-60"
              />
            </div>
            <div>
              <label htmlFor="node-h-input" className="text-[10px] uppercase tracking-wider os-text-muted">
                Height
              </label>
              <input
                id="node-h-input"
                type="number"
                min={100}
                readOnly={readOnly}
                disabled={readOnly}
                value={Math.round(primary.height)}
                onChange={(e) =>
                  onPatchNode(primary.id, { height: Math.max(100, Number(e.target.value)) })
                }
                className="w-full bg-[var(--vc-surface)] border border-[var(--vc-border)] rounded-lg px-2 py-1 text-xs font-mono os-text-primary disabled:opacity-60"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="node-tags-input" className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
              Tags (comma separated)
            </label>
            <input
              id="node-tags-input"
              type="text"
              readOnly={readOnly}
              disabled={readOnly}
              value={primary.tags.join(", ")}
              onChange={(e) =>
                onPatchNode(primary.id, {
                  tags: e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className="w-full bg-[var(--vc-surface)] border border-[var(--vc-border)] rounded-xl px-3 py-1.5 text-xs os-text-primary outline-none disabled:opacity-60"
            />
          </div>

          {primary.type === "sticky" && (
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
                Color
              </label>
              <div className="flex items-center gap-2" role="group" aria-label="Sticky note color">
                {STICKY_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    disabled={readOnly}
                    aria-pressed={primary.color === c}
                    aria-label={`Set color ${c}`}
                    onClick={() => onPatchNode(primary.id, { color: c })}
                    style={{ backgroundColor: c }}
                    className={`w-5 h-5 rounded-full border-2 disabled:opacity-50 ${
                      primary.color === c ? "border-[var(--vc-text)] scale-110" : "border-[var(--vc-border)]"
                    }`}
                  />
                ))}
              </div>
            </div>
          )}

          {primary.type === "gantt" && (
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
                Timeline Scale
              </label>
              <div className="grid grid-cols-3 gap-1" role="group" aria-label="Gantt zoom scale">
                {(["day", "week", "month"] as const).map((scale) => (
                  <button
                    key={scale}
                    type="button"
                    disabled={readOnly}
                    aria-pressed={primary.zoomScale === scale}
                    onClick={() => onPatchNode(primary.id, { zoomScale: scale })}
                    className={`py-1 rounded-lg text-[10px] font-semibold capitalize border disabled:opacity-50 ${
                      primary.zoomScale === scale
                        ? "bg-sky-500/20 border-[var(--vc-accent)] text-[var(--vc-accent)]"
                        : "bg-[var(--vc-surface)] border-[var(--vc-border)] os-text-muted"
                    }`}
                  >
                    {scale}
                  </button>
                ))}
              </div>
              <p className="text-[10px] os-text-muted">
                {primary.tasks.length} task{primary.tasks.length === 1 ? "" : "s"}
              </p>
            </div>
          )}

          {primary.type === "chart" && (
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
                Chart Kind
              </label>
              <div className="grid grid-cols-5 gap-1" role="group" aria-label="Chart kind">
                {(["bar", "line", "donut", "kpi", "progress"] as ChartKind[]).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    disabled={readOnly}
                    aria-pressed={primary.chartKind === kind}
                    onClick={() => onPatchNode(primary.id, { chartKind: kind })}
                    className={`py-1 rounded-lg text-[10px] font-semibold uppercase border disabled:opacity-50 ${
                      primary.chartKind === kind
                        ? "bg-violet-500/20 border-violet-400 text-violet-400"
                        : "bg-[var(--vc-surface)] border-[var(--vc-border)] os-text-muted"
                    }`}
                  >
                    {kind === "progress" ? "Prog" : kind}
                  </button>
                ))}
              </div>
            </div>
          )}

          {primary.type === "mindmap" && (
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
                Mind-Map Layout
              </label>
              <div className="grid grid-cols-3 gap-1" role="group" aria-label="Mind-map layout">
                {(["right", "radial", "outline"] as const).map((layout) => (
                  <button
                    key={layout}
                    type="button"
                    disabled={readOnly}
                    aria-pressed={primary.layout === layout}
                    onClick={() => onPatchNode(primary.id, { layout })}
                    className={`py-1 rounded-lg text-[10px] font-semibold capitalize border disabled:opacity-50 ${
                      primary.layout === layout
                        ? "bg-fuchsia-500/20 border-fuchsia-400 text-fuchsia-400"
                        : "bg-[var(--vc-surface)] border-[var(--vc-border)] os-text-muted"
                    }`}
                  >
                    {layout}
                  </button>
                ))}
              </div>
              <p className="text-[10px] os-text-muted">
                {primary.branches.length} branch{primary.branches.length === 1 ? "" : "es"}
              </p>
            </div>
          )}

          {primary.type === "decision" && (
            <div className="space-y-1.5">
              <label className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
                Decision Status
              </label>
              <div className="grid grid-cols-2 gap-1" role="group" aria-label="Decision status">
                {(["draft", "review", "approved", "rejected"] as DecisionStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={readOnly}
                    aria-pressed={primary.status === st}
                    onClick={() => onPatchNode(primary.id, { status: st })}
                    className={`py-1 rounded-lg text-[10px] font-semibold capitalize border disabled:opacity-50 ${
                      primary.status === st
                        ? "bg-teal-500/20 border-teal-400 text-teal-400"
                        : "bg-[var(--vc-surface)] border-[var(--vc-border)] os-text-muted"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          )}

          {primary.type === "table" && (
            <div className="text-[11px] os-text-muted flex items-center justify-between">
              <span>Table schema</span>
              <span className="font-mono os-text-primary">
                {primary.columns.length} cols · {primary.rows.length} rows
              </span>
            </div>
          )}

          {primary.type === "miniapp" && primary.appKind === "slider" && (
            <div className="text-[11px] os-text-muted flex items-center justify-between">
              <span>Slider parameters</span>
              <span className="font-mono os-text-primary">
                {Array.isArray(primary.state?.params) ? primary.state.params.length : 3} active
              </span>
            </div>
          )}

          {!readOnly && (
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--vc-border)]">
              <button
                type="button"
                onClick={() => onBringToFront(primary.id)}
                className="py-1.5 rounded-xl bg-[var(--vc-surface)] border border-[var(--vc-border)] hover:border-[var(--vc-accent)] text-[11px] os-text-primary"
              >
                Bring Front
              </button>
              <button
                type="button"
                onClick={() => onSendToBack(primary.id)}
                className="py-1.5 rounded-xl bg-[var(--vc-surface)] border border-[var(--vc-border)] hover:border-[var(--vc-accent)] text-[11px] os-text-primary"
              >
                Send Back
              </button>
            </div>
          )}
        </>
      )}
    </aside>
  );
}
