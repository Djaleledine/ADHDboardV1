"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Command, CornerDownLeft, FileUp, Search, Sparkles, X } from "lucide-react";

export type CommandCategory = "action" | "search" | "importer" | "workshop";

export interface CommandPaletteItem {
  id: string;
  label: string;
  description?: string;
  category: CommandCategory;
  shortcut?: string;
  keywords?: string[];
  onExecute: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  items: readonly CommandPaletteItem[];
  placeholder?: string;
}

const CATEGORY_LABEL: Record<CommandCategory, string> = {
  action: "Action",
  search: "Board Card",
  importer: "Import",
  workshop: "Workshop",
};

function renderCategoryIcon(category: CommandCategory) {
  switch (category) {
    case "importer":
      return <FileUp className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />;
    case "workshop":
      return <Sparkles className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />;
    case "search":
      return <Search className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />;
    default:
      return <Command className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />;
  }
}

/**
 * Unified `Cmd/Ctrl+K` Command Palette combining quick actions, board card
 * search, Miro/Excalidraw/Mermaid/Markdown importers, and Workshop controls.
 */
export function CommandPalette({
  open,
  onClose,
  items,
  placeholder = "Search cards, run commands, or import Miro / Mermaid / Excalidraw...",
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 40);
    return items
      .filter((item) => {
        const haystack = [
          item.label,
          item.description ?? "",
          item.category,
          ...(item.keywords ?? []),
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(q);
      })
      .slice(0, 40);
  }, [items, query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
        return;
      }
      if (e.key === "Enter") {
        const picked = filtered[activeIndex];
        if (picked) {
          e.preventDefault();
          picked.onExecute();
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, filtered, activeIndex, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="fixed inset-0 z-[900] flex items-start justify-center pt-[14vh] px-4 bg-slate-950/65 backdrop-blur-sm"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close command palette backdrop"
        className="fixed inset-0 w-full h-full cursor-default bg-transparent border-0"
      />
      <div
        className="relative z-10 w-full max-w-xl overflow-hidden rounded-xl border shadow-2xl"
        style={{
          backgroundColor: "var(--vc-surface-elevated, #0f172a)",
          borderColor: "var(--vc-border-strong, rgba(148,163,184,0.3))",
          color: "var(--vc-text, #f1f5f9)",
        }}
      >
        <div
          className="flex items-center gap-2.5 px-4 py-3 border-b"
          style={{ borderColor: "var(--vc-border, rgba(148,163,184,0.2))" }}
        >
          <Search className="w-4 h-4 shrink-0 text-slate-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            aria-label="Search commands and cards"
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-slate-500"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="p-1 rounded hover:bg-slate-800/70 text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ul
          role="listbox"
          aria-label="Matching commands"
          className="max-h-80 overflow-y-auto py-1.5"
        >
          {filtered.length === 0 ? (
            <li className="px-4 py-8 text-center text-xs text-slate-400">
              No matching commands, cards, or importers.
            </li>
          ) : (
            filtered.map((item, idx) => {
              const active = idx === activeIndex;
              return (
                <li key={item.id} role="option" aria-selected={active}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      item.onExecute();
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-4 py-2 text-left transition-colors ${
                      active ? "bg-sky-500/20 text-white" : "hover:bg-slate-800/50"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {renderCategoryIcon(item.category)}
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{item.label}</div>
                        {item.description && (
                          <div className="text-[11px] text-slate-400 truncate">
                            {item.description}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] uppercase tracking-wide text-slate-500">
                        {CATEGORY_LABEL[item.category]}
                      </span>
                      {item.shortcut && (
                        <kbd className="px-1.5 py-0.5 text-[10px] rounded border border-slate-700 bg-slate-900 text-slate-300">
                          {item.shortcut}
                        </kbd>
                      )}
                      {active && <CornerDownLeft className="w-3.5 h-3.5 text-sky-400" />}
                    </div>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}
