"use client";

import React, { useMemo } from "react";
import {
  ArrowUpRight,
  Blocks,
  Code2,
  FileCode,
  FileText,
  Film,
  Frame,
  Grid,
  Hand,
  Kanban,
  ListChecks,
  MousePointer2,
  PenTool,
  StickyNote,
} from "lucide-react";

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
  | "frame";

export interface ToolbarProps {
  activeTool: ToolMode;
  onSelectTool: (tool: ToolMode) => void;
  inkColor: string;
  onInkColorChange: (color: string) => void;
  snapToGridEnabled: boolean;
  onToggleSnapToGrid: () => void;
  readOnly?: boolean;
  primaryTools?: ToolMode[];
}

interface ToolDef {
  id: ToolMode;
  label: string;
  shortcut: string;
  icon: React.ComponentType<{ className?: string }>;
  accent?: string;
}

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
  readOnly = false,
  primaryTools,
}: ToolbarProps) {
  const orderedCardTools = useMemo(() => {
    if (!primaryTools || primaryTools.length === 0) return CARD_TOOLS;
    const rank = new Map<ToolMode, number>();
    primaryTools.forEach((t, idx) => rank.set(t, idx));
    return [...CARD_TOOLS].sort(
      (a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999)
    );
  }, [primaryTools]);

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
          if (!disabled) onSelectTool(tool.id);
        }}
        className={`group relative flex items-center justify-center w-10 h-10 rounded-xl transition-all disabled:opacity-35 disabled:cursor-not-allowed ${
          active
            ? "bg-sky-500 text-slate-950 shadow-lg shadow-sky-500/30 scale-[1.04]"
            : `${tool.accent ?? "os-text-primary"} hover:bg-slate-500/15`
        }`}
      >
        <Icon className="w-[17px] h-[17px]" aria-hidden="true" />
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
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed left-3 top-1/2 -translate-y-1/2 z-40 flex flex-col items-center gap-1 p-1.5 rounded-2xl os-glass backdrop-blur-xl border shadow-2xl max-h-[calc(100vh-110px)] overflow-y-auto"
    >
      <div role="group" aria-label="Navigation and drawing tools" className="flex flex-col items-center gap-1">
        {NAV_TOOLS.map(renderToolButton)}
      </div>

      <div className="w-7 h-px bg-slate-700/70 os-divider my-1" aria-hidden="true" />

      <div role="group" aria-label="Card creation tools" className="flex flex-col items-center gap-1">
        {orderedCardTools.map(renderToolButton)}
      </div>

      <div className="w-7 h-px bg-slate-700/70 os-divider my-1" aria-hidden="true" />

      <button
        type="button"
        disabled={readOnly}
        aria-pressed={snapToGridEnabled}
        aria-label={`Snap to Grid (G): ${snapToGridEnabled ? "ON" : "OFF"}`}
        onClick={onToggleSnapToGrid}
        title={`Snap to Grid (G): ${snapToGridEnabled ? "ON" : "OFF"}`}
        className={`relative flex items-center justify-center w-10 h-10 rounded-xl transition-all disabled:opacity-35 ${
          snapToGridEnabled
            ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
            : "os-text-muted hover:bg-slate-500/15"
        }`}
      >
        <Grid className="w-[17px] h-[17px]" aria-hidden="true" />
        <span aria-hidden="true" className="absolute bottom-0.5 right-1 text-[8px] font-mono opacity-55">
          G
        </span>
      </button>

      {activeTool === "ink" && !readOnly && (
        <div
          role="group"
          aria-label="Ink colors"
          className="fixed left-[68px] top-1/2 -translate-y-1/2 flex flex-col items-center gap-2 p-2 rounded-2xl os-popover backdrop-blur-xl border shadow-2xl vc-animate-pop"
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
                inkColor === color ? "border-sky-400 scale-115 ring-2 ring-sky-400/50" : "border-slate-800/60"
              }`}
              title={`Ink color ${color}`}
            />
          ))}
        </div>
      )}
    </nav>
  );
}
