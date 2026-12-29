"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { CanvasNode } from "@velocanvas/sync";
import { Compass, Search, Sparkles, X } from "lucide-react";
import type { SearchHit } from "../workers/spatial-client";
import { useFocusTrap } from "../hooks/useFocusTrap";

export interface CommandAction {
  id: string;
  label: string;
  hint?: string;
  shortcut?: string;
  run: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  nodesById: Map<string, CanvasNode>;
  onSearch: (query: string) => Promise<SearchHit[]>;
  onJumpToNode: (node: CanvasNode) => void;
  actions?: CommandAction[];
}

type PaletteEntry =
  | { kind: "action"; action: CommandAction }
  | { kind: "node"; hit: SearchHit; node: CanvasNode };

export function CommandPalette({
  open,
  onClose,
  nodesById,
  onSearch,
  onJumpToNode,
  actions = [],
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useFocusTrap(open, dialogRef, onClose);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    let cancelled = false;
    const run = async () => {
      const clean = query.replace(/^>\s*/, "").trim();
      if (!clean) {
        const recent = Array.from(nodesById.values())
          .slice(0, 6)
          .map((n) => ({
            id: n.id,
            score: 1,
            bm25_score: 0,
            vector_score: 0,
            snippet: `${n.type} · ${n.tags.join(", ")}`,
          }));
        if (!cancelled) {
          setHits(recent);
          setActiveIdx(0);
        }
        return;
      }
      const res = await onSearch(clean);
      if (!cancelled) {
        setHits(res);
        setActiveIdx(0);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [open, query, onSearch, nodesById]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const commandOnly = q.startsWith(">");
    const term = q.replace(/^>\s*/, "");

    const matchedActions = actions
      .filter(
        (a) =>
          !term ||
          a.label.toLowerCase().includes(term) ||
          (a.hint ?? "").toLowerCase().includes(term)
      )
      .slice(0, commandOnly ? 10 : term ? 4 : 5)
      .map((action): PaletteEntry => ({ kind: "action", action }));

    if (commandOnly) return matchedActions;

    const matchedNodes: PaletteEntry[] = [];
    for (const hit of hits) {
      const node = nodesById.get(hit.id);
      if (node) matchedNodes.push({ kind: "node", hit, node });
    }
    return [...matchedActions, ...matchedNodes];
  }, [query, actions, hits, nodesById]);

  if (!open) return null;

  const executeEntry = (entry: PaletteEntry | undefined) => {
    if (!entry) return;
    if (entry.kind === "action") {
      entry.action.run();
      onClose();
    } else {
      onJumpToNode(entry.node);
      onClose();
    }
  };

  return (
    <div
      data-wheel-trap="true"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[var(--vc-z-modal)] flex items-start justify-center pt-20 px-4 bg-black/60 backdrop-blur-sm"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="command-palette-title"
        className="w-full max-w-xl rounded-2xl os-popover border shadow-2xl overflow-hidden vc-animate-pop"
      >
        <h2 id="command-palette-title" className="sr-only">
          VeloCanvas Command Palette and Search
        </h2>
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--vc-border)]">
          <Search className="w-4 h-4 text-[var(--vc-accent)] shrink-0" aria-hidden="true" />
          <input
            autoFocus
            type="text"
            aria-label="Search cards or run a command"
            aria-controls="command-palette-results"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIdx((i) => Math.min(Math.max(0, entries.length - 1), i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                executeEntry(entries[activeIdx]);
              }
            }}
            placeholder="Search cards offline or run a command (type > for commands)..."
            className="flex-1 bg-transparent text-sm os-text-primary placeholder:text-[var(--vc-text-muted)] outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="p-1 rounded-lg hover:bg-[var(--vc-surface-hover)] os-text-muted"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          id="command-palette-results"
          role="listbox"
          aria-label="Search results and commands"
          data-wheel-trap="true"
          className="max-h-96 overflow-y-auto overscroll-contain divide-y divide-[var(--vc-border)]"
        >
          {entries.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs os-text-muted">
              No matching commands or cards found.
            </div>
          ) : (
            entries.map((entry, idx) => {
              const active = idx === activeIdx;
              if (entry.kind === "action") {
                return (
                  <button
                    key={`act:${entry.action.id}`}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => executeEntry(entry)}
                    onMouseEnter={() => setActiveIdx(idx)}
                    className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                      active ? "bg-violet-500/15" : "hover:bg-[var(--vc-surface-hover)]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Sparkles className="w-3.5 h-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold os-text-primary truncate">
                          {entry.action.label}
                        </div>
                        {entry.action.hint && (
                          <div className="text-[11px] os-text-muted truncate">
                            {entry.action.hint}
                          </div>
                        )}
                      </div>
                    </div>
                    {entry.action.shortcut && (
                      <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--vc-surface)] border border-[var(--vc-border)] os-text-muted shrink-0">
                        {entry.action.shortcut}
                      </kbd>
                    )}
                  </button>
                );
              }

              return (
                <button
                  key={`node:${entry.hit.id}`}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => executeEntry(entry)}
                  onMouseEnter={() => setActiveIdx(idx)}
                  className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                    active ? "bg-sky-500/15" : "hover:bg-[var(--vc-surface-hover)]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold os-text-primary truncate">
                        {entry.node.title}
                      </span>
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[var(--vc-surface-elevated)] text-[var(--vc-accent)]">
                        {entry.node.type}
                      </span>
                    </div>
                    <p className="text-[11px] os-text-muted truncate mt-0.5">
                      {entry.hit.snippet}
                    </p>
                  </div>
                  <Compass className="w-4 h-4 text-[var(--vc-accent)] shrink-0" aria-hidden="true" />
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
