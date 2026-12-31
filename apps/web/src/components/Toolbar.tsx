"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { MiniAppKind, NodeType } from "@velocanvas/sync";
import {
  ArrowUpRight,
  BarChart3,
  Calculator,
  CalendarRange,
  Code2,
  FileCode,
  FileText,
  Film,
  Frame,
  GitFork,
  Kanban,
  ListChecks,
  Network,
  PenTool,
  Plus,
  Redo2,
  ShieldCheck,
  SlidersHorizontal,
  StickyNote,
  Table2,
  Undo2,
} from "lucide-react";
import {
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
  onUndo?: () => void;
  onRedo?: () => void;
  readOnly?: boolean;
  primaryTools?: ToolMode[];
}

interface PickerCardDef {
  id: string;
  label: string;
  desc: string;
  tool?: ToolMode;
  type: NodeType;
  miniAppKind?: MiniAppKind;
  featured?: boolean;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
}

const ALL_PICKER_CARDS: PickerCardDef[] = [
  {
    id: "checklist",
    label: "Checklist",
    desc: "Things to tick off",
    tool: "checklist",
    type: "checklist",
    featured: true,
    icon: ListChecks,
  },
  {
    id: "sticky",
    label: "Note",
    desc: "A quick thought",
    tool: "sticky",
    type: "sticky",
    featured: true,
    icon: StickyNote,
  },
  {
    id: "gantt",
    label: "Timeline",
    desc: "Bars on a calendar",
    tool: "gantt",
    type: "gantt",
    featured: true,
    icon: CalendarRange,
  },
  {
    id: "slider",
    label: "Sliders",
    desc: "Numbers you can change",
    type: "miniapp",
    miniAppKind: "slider",
    featured: true,
    icon: SlidersHorizontal,
  },
  {
    id: "calculator",
    label: "Calculator",
    desc: "Adds up a price from other cards",
    tool: "miniapp",
    type: "miniapp",
    miniAppKind: "calculator",
    featured: true,
    icon: Calculator,
  },
  {
    id: "markdown",
    label: "Text",
    desc: "A page of writing",
    tool: "markdown",
    type: "markdown",
    featured: true,
    icon: FileCode,
  },
  {
    id: "kanban",
    label: "Board columns",
    desc: "Cards grouped by status",
    tool: "kanban",
    type: "kanban",
    icon: Kanban,
  },
  {
    id: "table",
    label: "Table",
    desc: "Rows, columns, and totals",
    tool: "table",
    type: "table",
    icon: Table2,
  },
  {
    id: "chart",
    label: "Goal & chart",
    desc: "Live total and progress bar",
    tool: "chart",
    type: "chart",
    icon: BarChart3,
  },
  {
    id: "mindmap",
    label: "Mind map",
    desc: "Branching ideas and outlines",
    tool: "mindmap",
    type: "mindmap",
    icon: GitFork,
  },
  {
    id: "decision",
    label: "Decision",
    desc: "Options, notes, and sign-off",
    tool: "decision",
    type: "decision",
    icon: ShieldCheck,
  },
  {
    id: "code",
    label: "Code",
    desc: "Run a quick snippet",
    tool: "code",
    type: "code",
    icon: Code2,
  },
  {
    id: "pdf",
    label: "PDF",
    desc: "Drop in a document",
    tool: "pdf",
    type: "pdf",
    icon: FileText,
  },
  {
    id: "video",
    label: "Video",
    desc: "Clip with bookmarks",
    tool: "video",
    type: "video",
    icon: Film,
  },
  {
    id: "frame",
    label: "Section",
    desc: "Group cards for presenting",
    tool: "frame",
    type: "frame",
    icon: Frame,
  },
];

const INK_SWATCHES = ["#1f5fd6", "#dc2626", "#ca8a04", "#047857", "#6d28d9", "#475569"];

export function Toolbar({
  activeTool,
  onSelectTool,
  inkColor,
  onInkColorChange,
  onInsertCloudStencil,
  onCreateCard,
  onUndo,
  onRedo,
  readOnly = false,
}: ToolbarProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const [stencilsOpen, setStencilsOpen] = useState(false);
  const [stencilQuery, setStencilQuery] = useState("");
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  const addButtonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const filteredStencils = useMemo(() => searchCloudStencils(stencilQuery), [stencilQuery]);

  const visibleCards = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (trimmed) {
      return ALL_PICKER_CARDS.filter(
        (c) =>
          c.label.toLowerCase().includes(trimmed) ||
          c.desc.toLowerCase().includes(trimmed) ||
          c.id.toLowerCase().includes(trimmed)
      );
    }
    return showAll ? ALL_PICKER_CARDS : ALL_PICKER_CARDS.filter((c) => c.featured);
  }, [query, showAll]);

  useEffect(() => {
    if (!pickerOpen && !stencilsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setPickerOpen(false);
        setStencilsOpen(false);
        addButtonRef.current?.focus();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (addButtonRef.current?.contains(target)) return;
      setPickerOpen(false);
      setStencilsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [pickerOpen, stencilsOpen]);

  const handleTogglePicker = () => {
    if (addButtonRef.current) {
      setAnchorRect(addButtonRef.current.getBoundingClientRect());
    }
    setStencilsOpen(false);
    setPickerOpen((prev) => !prev);
  };

  const handlePickCard = (item: PickerCardDef) => {
    if (onCreateCard) {
      onCreateCard(item.type, item.miniAppKind);
    } else if (item.tool) {
      onSelectTool(item.tool);
    }
    setPickerOpen(false);
    setQuery("");
  };

  if (readOnly) return null;

  const popoverLeft = anchorRect ? Math.max(12, Math.min(anchorRect.left, window.innerWidth - 340)) : 12;
  const popoverBottom = anchorRect ? Math.max(68, window.innerHeight - anchorRect.top + 10) : 68;

  return (
    <>
      <nav
        aria-label="Board actions"
        data-wheel-trap="true"
        onPointerDown={(e) => e.stopPropagation()}
        className="fixed bottom-3 left-3 z-[var(--vc-z-hud)] flex items-center gap-1.5 p-1.5 rounded-2xl os-glass border shadow-xl"
      >
        <button
          ref={addButtonRef}
          type="button"
          aria-expanded={pickerOpen}
          aria-haspopup="dialog"
          onClick={handleTogglePicker}
          className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-xl bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-[14px] font-semibold hover:opacity-95 transition-opacity"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Add a card</span>
        </button>

        {onUndo && (
          <button
            type="button"
            onClick={onUndo}
            aria-label="Undo"
            title="Undo"
            className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-xl os-surface-btn border text-[13px] font-medium"
          >
            <Undo2 className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Undo</span>
          </button>
        )}

        {onRedo && (
          <button
            type="button"
            onClick={onRedo}
            aria-label="Redo"
            title="Redo"
            className="inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-xl os-surface-btn border text-[13px] font-medium"
          >
            <Redo2 className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Redo</span>
          </button>
        )}

        <div className="w-px h-6 os-divider mx-0.5 hidden sm:block" aria-hidden="true" />

        <button
          type="button"
          aria-pressed={activeTool === "arrow"}
          aria-label="Connect cards with an arrow"
          title="Connect"
          onClick={() => onSelectTool(activeTool === "arrow" ? "select" : "arrow")}
          className={`hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-xl border transition-colors ${
            activeTool === "arrow"
              ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] border-[var(--vc-accent)]"
              : "os-surface-btn os-text-muted"
          }`}
        >
          <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          aria-pressed={activeTool === "ink"}
          aria-label="Draw"
          title="Draw"
          onClick={() => onSelectTool(activeTool === "ink" ? "select" : "ink")}
          className={`hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-xl border transition-colors ${
            activeTool === "ink"
              ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] border-[var(--vc-accent)]"
              : "os-surface-btn os-text-muted"
          }`}
        >
          <PenTool className="w-4 h-4" aria-hidden="true" />
        </button>

        {activeTool === "ink" && (
          <div role="group" aria-label="Ink colors" className="hidden sm:flex items-center gap-1.5 pl-1">
            {INK_SWATCHES.map((color) => (
              <button
                key={color}
                type="button"
                aria-pressed={inkColor === color}
                aria-label={`Ink color ${color}`}
                onClick={() => onInkColorChange(color)}
                style={{ backgroundColor: color }}
                className={`w-6 h-6 rounded-full border-2 transition-transform ${
                  inkColor === color ? "border-[var(--vc-text)] scale-110" : "border-transparent"
                }`}
              />
            ))}
          </div>
        )}
      </nav>

      {pickerOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Add a card"
            data-wheel-trap="true"
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              left: popoverLeft,
              bottom: popoverBottom,
              zIndex: "var(--vc-z-popover)" as unknown as number,
              backgroundColor: "var(--vc-surface)",
              borderColor: "var(--vc-border-strong)",
            }}
            className="w-[min(360px,calc(100vw-24px))] max-h-[70vh] flex flex-col rounded-2xl border shadow-2xl p-3 gap-2.5 text-[var(--vc-text)]"
          >
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a card"
              aria-label="Find a card"
              className="w-full rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 py-2 min-h-[40px] text-[14px] text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
            />
            <div className="grid grid-cols-2 gap-1.5 overflow-y-auto overscroll-contain pr-0.5">
              {visibleCards.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-tool={item.tool ?? item.id}
                    onClick={() => handlePickCard(item)}
                    className="flex flex-col items-start gap-1 rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] hover:bg-[var(--vc-surface-hover)] hover:border-[var(--vc-accent)] p-2.5 text-left transition-colors min-h-[60px]"
                  >
                    <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--vc-text)]">
                      <Icon className="w-4 h-4 text-[var(--vc-accent)] shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    <span className="text-[13px] text-[var(--vc-text-muted)] leading-snug">
                      {item.desc}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--vc-border)]">
              {!query.trim() && (
                <button
                  type="button"
                  onClick={() => setShowAll((prev) => !prev)}
                  className="text-[13px] font-medium text-[var(--vc-accent)] hover:underline px-1 py-1"
                >
                  {showAll ? "Show top 6" : `Show all ${ALL_PICKER_CARDS.length} cards`}
                </button>
              )}
              {onInsertCloudStencil && (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => {
                    setPickerOpen(false);
                    setStencilsOpen(true);
                  }}
                  className="ml-auto inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] px-2 py-1 rounded-lg hover:bg-[var(--vc-surface-hover)]"
                >
                  <Network className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Icons</span>
                </button>
              )}
            </div>
          </div>,
          document.body
        )}

      {stencilsOpen &&
        onInsertCloudStencil &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Cloud architecture stencils"
            data-wheel-trap="true"
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              left: popoverLeft,
              bottom: popoverBottom,
              zIndex: "var(--vc-z-popover)" as unknown as number,
              backgroundColor: "var(--vc-surface)",
              borderColor: "var(--vc-border-strong)",
            }}
            className="w-72 max-h-80 flex flex-col rounded-2xl border shadow-2xl p-3 gap-2 text-[var(--vc-text)]"
          >
            <input
              type="search"
              autoFocus
              value={stencilQuery}
              onChange={(e) => setStencilQuery(e.target.value)}
              placeholder="Find an icon"
              aria-label="Filter cloud stencils"
              className="w-full rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 py-2 text-[14px] text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)]"
            />
            <div className="grid grid-cols-2 gap-1.5 overflow-y-auto overscroll-contain pr-0.5">
              {filteredStencils.map((stencil) => (
                <button
                  key={stencil.id}
                  type="button"
                  onClick={() => {
                    onInsertCloudStencil(stencil);
                    setStencilsOpen(false);
                    setStencilQuery("");
                  }}
                  className="flex flex-col items-center gap-1 rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] hover:bg-[var(--vc-surface-hover)] p-2 text-center"
                >
                  <img
                    src={cloudStencilToDataUri(stencil)}
                    alt=""
                    className="w-6 h-6"
                    aria-hidden="true"
                  />
                  <span className="text-[13px] font-medium text-[var(--vc-text)] truncate w-full">
                    {stencil.shortLabel}
                  </span>
                </button>
              ))}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
