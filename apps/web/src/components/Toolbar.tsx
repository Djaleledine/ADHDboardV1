"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { MiniAppKind, NodeType } from "@velocanvas/sync";
import {
  ArrowUpRight,
  BarChart3,
  Blocks,
  CalendarRange,
  Code2,
  FileCode,
  FileText,
  Film,
  Frame,
  GitFork,
  Grid,
  Hand,
  Kanban,
  LayoutGrid,
  ListChecks,
  MousePointer2,
  Network,
  PenTool,
  ShieldCheck,
  SlidersHorizontal,
  StickyNote,
  Table2,
} from "lucide-react";
import {
  CLOUD_STENCILS,
  cloudStencilToDataUri,
  searchCloudStencils,
  type CloudStencil,
} from "../canvas/stencils/cloud-icons";

export type ToolMode =
  | "select"
  | "pan"
  | "arrow"
  | "ink"
  | "sticky"
  | "markdown"
  | "checklist"
  | "kanban"
  | "miniapp"
  | "pdf"
  | "video"
  | "code"
  | "frame"
  | "gantt"
  | "table"
  | "chart"
  | "mindmap"
  | "decision";

export interface ToolbarProps {
  activeTool: ToolMode;
  onSelectTool: (tool: ToolMode) => void;
  inkColor: string;
  onInkColorChange: (color: string) => void;
  snapToGridEnabled: boolean;
  onToggleSnapToGrid: () => void;
  onInsertCloudStencil?: (stencil: CloudStencil) => void;
  onCreateCard?: (type: NodeType, miniAppKind?: MiniAppKind) => void;
  readOnly?: boolean;
  primaryTools?: ToolMode[];
}

interface ToolDef {
  id: ToolMode;
  label: string;
  shortcut: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
  accent?: string;
}

interface SuiteCardDef {
  id: string;
  label: string;
  desc: string;
  type: NodeType;
  miniAppKind?: MiniAppKind;
  accent: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
}

const SUITE_CARDS: SuiteCardDef[] = [
  {
    id: "gantt",
    label: "Gantt Timeline",
    desc: "Schedule bars & dependencies",
    type: "gantt",
    accent: "text-sky-400",
    icon: CalendarRange,
  },
  {
    id: "table",
    label: "Live Table",
    desc: "Spreadsheets & formula columns",
    type: "table",
    accent: "text-emerald-400",
    icon: Table2,
  },
  {
    id: "chart",
    label: "Live Chart / KPI",
    desc: "Bar, line, donut & KPI gauges",
    type: "chart",
    accent: "text-violet-400",
    icon: BarChart3,
  },
  {
    id: "slider",
    label: "Parameter Slider",
    desc: "Two-way named numeric inputs",
    type: "miniapp",
    miniAppKind: "slider",
    accent: "text-amber-400",
    icon: SlidersHorizontal,
  },
  {
    id: "mindmap",
    label: "Mind-Map",
    desc: "Branching ideas & outlines",
    type: "mindmap",
    accent: "text-fuchsia-400",
    icon: GitFork,
  },
  {
    id: "decision",
    label: "Decision Gate",
    desc: "Options, pros/cons & approval",
    type: "decision",
    accent: "text-teal-400",
    icon: ShieldCheck,
  },
];

const NAV_TOOLS: ToolDef[] = [
  { id: "select", label: "Select", shortcut: "V", icon: MousePointer2 },
  { id: "pan", label: "Pan", shortcut: "H", icon: Hand },
  { id: "arrow", label: "Arrow Connector", shortcut: "A", icon: ArrowUpRight },
  { id: "ink", label: "Freehand Ink", shortcut: "D", icon: PenTool },
];

const CARD_TOOLS: ToolDef[] = [
  { id: "sticky", label: "Sticky Note", shortcut: "S", icon: StickyNote },
  { id: "checklist", label: "Cross-List", shortcut: "L", icon: ListChecks, accent: "text-emerald-400" },
  { id: "kanban", label: "Kanban Board", shortcut: "K", icon: Kanban },
  { id: "miniapp", label: "Utility Mini-App", shortcut: "W", icon: Blocks, accent: "text-violet-400" },
  { id: "markdown", label: "Markdown Note", shortcut: "M", icon: FileCode },
  { id: "code", label: "Code Cell", shortcut: "C", icon: Code2 },
  { id: "pdf", label: "PDF Card", shortcut: "P", icon: FileText },
  { id: "video", label: "Video Card", shortcut: "I", icon: Film },
  { id: "frame", label: "Presentation Frame", shortcut: "F", icon: Frame },
];

const INK_SWATCHES = ["#38bdf8", "#f43f5e", "#facc15", "#34d399", "#a78bfa", "#64748b"];

export function Toolbar({
  activeTool,
  onSelectTool,
  inkColor,
  onInkColorChange,
  snapToGridEnabled,
  onToggleSnapToGrid,
  onInsertCloudStencil,
  onCreateCard,
  readOnly = false,
  primaryTools,
}: ToolbarProps) {
  const [stencilsOpen, setStencilsOpen] = useState(false);
  const [suiteOpen, setSuiteOpen] = useState(false);
  const [stencilQuery, setStencilQuery] = useState("");

  useEffect(() => {
    if (!suiteOpen && !stencilsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSuiteOpen(false);
        setStencilsOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [suiteOpen, stencilsOpen]);

  const orderedCardTools = useMemo(() => {
    if (!primaryTools || primaryTools.length === 0) return CARD_TOOLS;
    const rank = new Map<ToolMode, number>();
    primaryTools.forEach((t, idx) => rank.set(t, idx));
    return [...CARD_TOOLS].sort(
      (a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999)
    );
  }, [primaryTools]);

  const filteredStencils = useMemo(
    () => (stencilQuery.trim() ? searchCloudStencils(stencilQuery) : CLOUD_STENCILS),
    [stencilQuery]
  );

  const renderToolButton = (tool: ToolDef) => {
    const Icon = tool.icon;
    const active = activeTool === tool.id;
    const disabled = readOnly && tool.id !== "select" && tool.id !== "pan";
    return (
      <button
        key={tool.id}
        type="button"
        data-tool={tool.id}
        disabled={disabled}
        aria-pressed={active}
        aria-label={`${tool.label} (${tool.shortcut})`}
        title={disabled ? "Read-only mode" : `${tool.label} (${tool.shortcut})`}
        onClick={() => {
          if (!disabled) {
            setStencilsOpen(false);
            setSuiteOpen(false);
            onSelectTool(tool.id);
          }
        }}
        className={`group relative flex items-center justify-center w-9 h-9 rounded-xl transition-all disabled:opacity-35 disabled:cursor-not-allowed ${
          active
            ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] shadow-lg scale-[1.04]"
            : `${tool.accent ?? "os-text-primary"} hover:bg-[var(--vc-surface-hover)]`
        }`}
      >
        <Icon className="w-[16px] h-[16px]" aria-hidden="true" />
        <span
          aria-hidden="true"
          className="absolute bottom-0.5 right-1 text-[8px] font-mono opacity-55"
        >
          {tool.shortcut}
        </span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Canvas Tools"
      data-wheel-trap="true"
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed left-3 top-[calc(var(--vc-topbar-h,64px)+0.75rem)] z-[var(--vc-z-hud)] flex flex-col items-center gap-0.5 p-1.5 rounded-2xl os-glass backdrop-blur-xl border shadow-2xl max-h-[calc(100dvh-var(--vc-topbar-h,64px)-1.5rem)] overflow-y-auto overscroll-contain"
    >
      <div role="group" aria-label="Navigation and drawing tools" className="flex flex-col items-center gap-0.5">
        {NAV_TOOLS.map(renderToolButton)}
      </div>

      <div className="w-7 h-px os-divider my-0.5" aria-hidden="true" />

      <div role="group" aria-label="Card creation tools" className="flex flex-col items-center gap-0.5">
        {orderedCardTools.map(renderToolButton)}
        {onCreateCard && !readOnly && (
          <button
            type="button"
            aria-expanded={suiteOpen}
            aria-haspopup="dialog"
            aria-label="More cards and suite tools"
            title="More Cards (Suite +)"
            onClick={() => {
              setStencilsOpen(false);
              setSuiteOpen((prev) => !prev);
            }}
            className={`relative flex items-center justify-center w-9 h-9 rounded-xl transition-all ${
              suiteOpen
                ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] shadow-lg"
                : "text-amber-400 hover:bg-[var(--vc-surface-hover)]"
            }`}
          >
            <LayoutGrid className="w-[16px] h-[16px]" aria-hidden="true" />
            <span
              aria-hidden="true"
              className="absolute bottom-0.5 right-1 text-[8px] font-mono opacity-65"
            >
              +
            </span>
          </button>
        )}
        {onInsertCloudStencil && !readOnly && (
          <button
            type="button"
            aria-expanded={stencilsOpen}
            aria-label="Cloud architecture stencils"
            title="Cloud & Architecture Stencils"
            onClick={() => {
              setSuiteOpen(false);
              setStencilsOpen((prev) => !prev);
            }}
            className={`relative flex items-center justify-center w-9 h-9 rounded-xl transition-all ${
              stencilsOpen
                ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] shadow-lg"
                : "text-sky-400 hover:bg-[var(--vc-surface-hover)]"
            }`}
          >
            <Network className="w-[16px] h-[16px]" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="w-7 h-px os-divider my-0.5" aria-hidden="true" />

      <button
        type="button"
        disabled={readOnly}
        aria-pressed={snapToGridEnabled}
        aria-label={`Snap to Grid (G): ${snapToGridEnabled ? "ON" : "OFF"}`}
        onClick={onToggleSnapToGrid}
        title={`Snap to Grid (G): ${snapToGridEnabled ? "ON" : "OFF"}`}
        className={`relative flex items-center justify-center w-9 h-9 rounded-xl transition-all disabled:opacity-35 ${
          snapToGridEnabled
            ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
            : "os-text-muted hover:bg-[var(--vc-surface-hover)]"
        }`}
      >
        <Grid className="w-[16px] h-[16px]" aria-hidden="true" />
        <span aria-hidden="true" className="absolute bottom-0.5 right-1 text-[8px] font-mono opacity-55">
          G
        </span>
      </button>

      {activeTool === "ink" && !readOnly && (
        <div
          role="group"
          aria-label="Ink colors"
          className="fixed left-[68px] top-1/2 -translate-y-1/2 z-[var(--vc-z-popover)] flex flex-col items-center gap-2 p-2 rounded-2xl os-popover backdrop-blur-xl border shadow-2xl vc-animate-pop"
        >
          {INK_SWATCHES.map((color) => (
            <button
              key={color}
              type="button"
              aria-pressed={inkColor === color}
              aria-label={`Ink color ${color}`}
              onClick={() => onInkColorChange(color)}
              style={{ backgroundColor: color }}
              className={`w-5 h-5 rounded-full border-2 transition-transform ${
                inkColor === color
                  ? "border-[var(--vc-accent)] scale-115 ring-2 ring-sky-400/50"
                  : "border-[var(--vc-border)]"
              }`}
              title={`Ink color ${color}`}
            />
          ))}
        </div>
      )}

      {suiteOpen && onCreateCard && !readOnly && (
        <div
          role="dialog"
          aria-label="More cards suite"
          data-wheel-trap="true"
          className="fixed left-[68px] top-1/2 -translate-y-1/2 z-[var(--vc-z-popover)] w-72 rounded-2xl os-popover backdrop-blur-xl border shadow-2xl p-2.5 space-y-2 vc-animate-pop"
        >
          <div className="px-1 flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
              Suite Cards
            </span>
            <span className="text-[10px] font-mono text-[var(--vc-accent)]">1-click add</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {SUITE_CARDS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onCreateCard(item.type, item.miniAppKind);
                    setSuiteOpen(false);
                  }}
                  className="flex flex-col items-start gap-1 rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] hover:bg-[var(--vc-surface-hover)] hover:border-[var(--vc-accent)]/50 p-2 text-left transition-colors"
                >
                  <span className="inline-flex items-center gap-1.5 w-full min-w-0">
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${item.accent}`} aria-hidden="true" />
                    <span className="text-[11px] font-semibold os-text-primary truncate">
                      {item.label}
                    </span>
                  </span>
                  <span className="text-[10px] os-text-muted leading-tight line-clamp-2">
                    {item.desc}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {stencilsOpen && onInsertCloudStencil && !readOnly && (
        <div
          role="dialog"
          aria-label="Cloud architecture stencils"
          data-wheel-trap="true"
          className="fixed left-[68px] top-1/2 -translate-y-1/2 z-[var(--vc-z-popover)] w-64 max-h-80 flex flex-col rounded-2xl os-popover backdrop-blur-xl border shadow-2xl p-2.5 gap-2 vc-animate-pop"
        >
          <input
            type="search"
            value={stencilQuery}
            onChange={(e) => setStencilQuery(e.target.value)}
            placeholder="Filter stencils..."
            aria-label="Filter cloud stencils"
            className="w-full rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface)] px-2.5 py-1.5 text-xs os-text-primary outline-none focus:border-[var(--vc-accent)]"
          />
          <div
            data-wheel-trap="true"
            className="grid grid-cols-2 gap-1.5 overflow-y-auto overscroll-contain pr-0.5"
          >
            {filteredStencils.map((stencil) => (
              <button
                key={stencil.id}
                type="button"
                onClick={() => {
                  onInsertCloudStencil(stencil);
                  setStencilsOpen(false);
                  setStencilQuery("");
                }}
                title={stencil.description}
                className="flex flex-col items-center gap-1 rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] hover:bg-[var(--vc-surface-hover)] p-2 text-center transition-colors"
              >
                <img
                  src={cloudStencilToDataUri(stencil)}
                  alt=""
                  className="w-6 h-6"
                  aria-hidden="true"
                />
                <span className="text-[10px] font-semibold os-text-primary truncate w-full">
                  {stencil.shortLabel}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </nav>
  );
}
