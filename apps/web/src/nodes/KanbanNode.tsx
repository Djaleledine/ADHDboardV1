"use client";

import React, { useState } from "react";
import type { KanbanCard, KanbanColumn, KanbanNodeData } from "@velocanvas/sync";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Check,
  FileText,
  Link2,
  ListChecks,
  Plus,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useTransfer } from "../components/dataflow/TransferContext";

export interface KanbanNodeProps {
  node: KanbanNodeData;
  onPatch: (id: string, patch: Partial<KanbanNodeData>) => void;
  onInspectCard?: (nodeId: string, colId: string, cardId: string) => void;
  readOnly?: boolean;
}

const PRIORITY_DOT: Record<string, string> = {
  high: "bg-rose-400",
  med: "bg-amber-400",
  low: "bg-sky-400",
};

export function KanbanNode({
  node,
  onPatch,
  onInspectCard,
  readOnly = false,
}: KanbanNodeProps) {
  const { openSendViaArrow } = useTransfer();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [newColTitle, setNewColTitle] = useState("");
  const [addingCol, setAddingCol] = useState(false);

  const handleSendColumn = (col: KanbanColumn, e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    openSendViaArrow(
      {
        nodeId: node.id,
        nodeType: "kanban",
        kind: "task-list",
        label: col.title,
        rawValue: col.cards,
        columnId: col.id,
      },
      { x: rect.left, y: rect.bottom + 4 }
    );
  };

  const handleSendCard = (
    col: KanbanColumn,
    card: KanbanCard,
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    openSendViaArrow(
      {
        nodeId: node.id,
        nodeType: "kanban",
        kind: "task",
        label: card.title,
        rawValue: card,
        columnId: col.id,
        itemId: card.id,
      },
      { x: rect.left, y: rect.bottom + 4 }
    );
  };

  const addCard = (colId: string) => {
    if (readOnly) return;
    const text = (drafts[colId] ?? "").trim();
    if (!text) return;
    const columns = node.columns.map((col) =>
      col.id === colId
        ? {
            ...col,
            cards: [
              ...col.cards,
              { id: crypto.randomUUID(), title: text, done: false, priority: "med" as const },
            ],
          }
        : col
    );
    onPatch(node.id, { columns });
    setDrafts((prev) => ({ ...prev, [colId]: "" }));
  };

  const moveCard = (colIndex: number, cardId: string, delta: -1 | 1) => {
    if (readOnly) return;
    const nextIdx = (colIndex + delta + node.columns.length) % node.columns.length;
    const sourceCol = node.columns[colIndex];
    const card = sourceCol?.cards.find((c) => c.id === cardId);
    if (!sourceCol || !card) return;

    const columns = node.columns.map((col, idx) => {
      if (idx === colIndex) return { ...col, cards: col.cards.filter((c) => c.id !== cardId) };
      if (idx === nextIdx) return { ...col, cards: [...col.cards, card] };
      return col;
    });
    onPatch(node.id, { columns });
  };

  const toggleCardDone = (colId: string, cardId: string) => {
    if (readOnly) return;
    const columns = node.columns.map((col) =>
      col.id === colId
        ? {
            ...col,
            cards: col.cards.map((c) => (c.id === cardId ? { ...c, done: !c.done } : c)),
          }
        : col
    );
    onPatch(node.id, { columns });
  };

  const removeCard = (colId: string, cardId: string) => {
    if (readOnly) return;
    const columns = node.columns.map((col) =>
      col.id === colId ? { ...col, cards: col.cards.filter((c) => c.id !== cardId) } : col
    );
    onPatch(node.id, { columns });
  };

  const addColumn = () => {
    if (readOnly) return;
    const title = newColTitle.trim();
    if (!title) return;
    onPatch(node.id, {
      columns: [...node.columns, { id: `col-${crypto.randomUUID().slice(0, 6)}`, title, cards: [] }],
    });
    setNewColTitle("");
    setAddingCol(false);
  };

  const removeColumn = (colId: string) => {
    if (readOnly || node.columns.length <= 1) return;
    onPatch(node.id, {
      columns: node.columns.filter((c) => c.id !== colId),
    });
  };

  return (
    <div
      data-wheel-trap="true"
      className="flex gap-3 h-full p-3 overflow-x-auto overscroll-contain bg-[var(--vc-surface)] text-[var(--vc-text)]"
    >
      {node.columns.map((col, colIdx) => (
        <div
          key={col.id}
          role="group"
          aria-label={`Kanban column ${col.title}`}
          className="flex flex-col w-52 shrink-0 rounded-xl bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)] p-2.5"
        >
          <div className="flex items-center justify-between gap-1 mb-2.5 px-0.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--vc-text)] truncate">
                {col.title}
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--vc-surface)] border border-[var(--vc-border)] text-[var(--vc-text-muted)]">
                {col.cards.length}
              </span>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              {!readOnly && (
                <button
                  type="button"
                  onClick={(e) => handleSendColumn(col, e)}
                  aria-label={`Send column ${col.title} via arrow`}
                  title="Send column cards via arrow"
                  className="p-0.5 rounded text-[var(--vc-text-muted)] hover:text-sky-400 hover:bg-sky-500/15"
                >
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
              {node.columns.length > 1 && !readOnly && (
                <button
                  type="button"
                  onClick={() => removeColumn(col.id)}
                  aria-label={`Delete column ${col.title}`}
                  title="Delete column"
                  className="p-0.5 rounded text-[var(--vc-text-muted)] hover:text-[var(--vc-danger)] hover:bg-rose-500/10"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div
            data-wheel-trap="true"
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-2 pr-0.5"
          >
            {col.cards.map((card) => {
              const subTotal = card.subtasks?.length ?? 0;
              const subDone = card.subtasks?.filter((s) => s.done).length ?? 0;
              const hasMeta =
                Boolean(card.dueDate) ||
                Boolean(card.assignee) ||
                Boolean(card.notes?.trim()) ||
                subTotal > 0;
              const linkSymbol = card.linkedRef?.mode === "two-way" ? "↔" : "→";

              return (
                <div
                  key={card.id}
                  onClick={() => onInspectCard?.(node.id, col.id, card.id)}
                  style={
                    card.done
                      ? { backgroundColor: "color-mix(in srgb, var(--vc-surface) 60%, transparent)" }
                      : undefined
                  }
                  className={`group/card p-2.5 rounded-lg text-xs border transition-all cursor-pointer ${
                    card.done
                      ? "border-[var(--vc-border)] text-[var(--vc-text-muted)]"
                      : "bg-[var(--vc-surface)] border-[var(--vc-border-strong)] hover:border-[var(--vc-accent)] text-[var(--vc-text)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <button
                      type="button"
                      disabled={readOnly}
                      aria-label={card.done ? `Reopen card ${card.title}` : `Complete card ${card.title}`}
                      aria-pressed={Boolean(card.done)}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCardDone(col.id, card.id);
                      }}
                      title={card.done ? "Mark open" : "Cross off"}
                      className={`mt-0.5 w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 transition-colors disabled:opacity-60 ${
                        card.done
                          ? "bg-emerald-500 border-emerald-400 text-slate-950"
                          : "border-[var(--vc-border-strong)] hover:border-[var(--vc-accent)]"
                      }`}
                    >
                      {card.done && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </button>

                    <span className={`flex-1 leading-snug ${card.done ? "line-through" : ""}`}>
                      {card.title}
                    </span>

                    {card.linkedRef && (
                      <span
                        title={`Linked (${card.linkedRef.mode})`}
                        className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-sky-500/15 text-sky-400 text-[9px] font-mono shrink-0"
                      >
                        <Link2 className="w-2.5 h-2.5" />
                        {linkSymbol}
                      </span>
                    )}

                    {card.priority && (
                      <span
                        title={`Priority: ${card.priority}`}
                        className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                          PRIORITY_DOT[card.priority] ?? "bg-slate-500"
                        }`}
                      />
                    )}
                  </div>

                  {hasMeta && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-2 pl-5 text-[10px] text-[var(--vc-text-muted)]">
                      {card.dueDate && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)]">
                          <Calendar className="w-2.5 h-2.5 text-[var(--vc-accent)]" />
                          {card.dueDate}
                        </span>
                      )}
                      {card.assignee && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)]">
                          <User className="w-2.5 h-2.5 text-violet-400" />
                          {card.assignee}
                        </span>
                      )}
                      {subTotal > 0 && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)] text-[var(--vc-success)]">
                          <ListChecks className="w-2.5 h-2.5" />
                          {subDone}/{subTotal}
                        </span>
                      )}
                      {card.notes?.trim() && (
                        <span title="Has notes" className="text-[var(--vc-text-muted)]">
                          <FileText className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>
                  )}

                  {!readOnly && (
                    <div className="flex items-center justify-end gap-0.5 mt-1.5 opacity-0 group-hover/card:opacity-100 focus-within:opacity-100 transition-opacity">
                      <button
                        type="button"
                        aria-label={`Send card ${card.title} via arrow`}
                        title="Send card via arrow"
                        onClick={(e) => handleSendCard(col, card, e)}
                        className="p-0.5 rounded hover:bg-sky-500/20 text-[var(--vc-text-muted)] hover:text-sky-400"
                      >
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                      {node.columns.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Move ${card.title} left`}
                          title="Move left"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveCard(colIdx, card.id, -1);
                          }}
                          className="p-0.5 rounded hover:bg-sky-500/20 text-[var(--vc-accent)]"
                        >
                          <ArrowLeft className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Move ${card.title} right`}
                        title="Move right"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveCard(colIdx, card.id, 1);
                        }}
                        className="p-0.5 rounded hover:bg-sky-500/20 text-[var(--vc-accent)]"
                      >
                        <ArrowRight className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove card ${card.title}`}
                        title="Remove card"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeCard(col.id, card.id);
                        }}
                        className="p-0.5 rounded hover:bg-rose-500/20 text-[var(--vc-danger)]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {!readOnly && (
            <div className="mt-2.5 flex items-center gap-1.5">
              <input
                type="text"
                aria-label={`New card in ${col.title}`}
                value={drafts[col.id] ?? ""}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [col.id]: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addCard(col.id);
                }}
                placeholder="Add card..."
                className="flex-1 min-w-0 bg-[var(--vc-surface)] border border-[var(--vc-border)] focus:border-[var(--vc-accent)] rounded-md px-2 py-1 text-[11px] text-[var(--vc-text)] placeholder:text-[var(--vc-text-muted)] outline-none"
              />
              <button
                type="button"
                aria-label={`Add card to ${col.title}`}
                onClick={() => addCard(col.id)}
                className="p-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      ))}

      {/* Add Column */}
      {!readOnly && (
        <div className="w-40 shrink-0">
          {addingCol ? (
            <div className="rounded-xl bg-[var(--vc-surface-elevated)] border border-[var(--vc-border-strong)] p-2.5 space-y-2">
              <input
                autoFocus
                type="text"
                aria-label="New column name"
                value={newColTitle}
                onChange={(e) => setNewColTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addColumn();
                  if (e.key === "Escape") setAddingCol(false);
                }}
                placeholder="Column name..."
                className="w-full bg-[var(--vc-surface)] border border-[var(--vc-border)] rounded-md px-2 py-1 text-[11px] text-[var(--vc-text)] placeholder:text-[var(--vc-text-muted)] outline-none"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={addColumn}
                  className="flex-1 py-1 rounded-md bg-sky-500 text-slate-950 text-[10px] font-semibold"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => setAddingCol(false)}
                  className="px-2 py-1 rounded-md bg-[var(--vc-surface)] border border-[var(--vc-border)] text-[var(--vc-text-muted)] text-[10px]"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              aria-label="Add Kanban column"
              onClick={() => setAddingCol(true)}
              className="w-full py-2.5 px-3 rounded-xl border border-dashed border-[var(--vc-border-strong)] hover:border-[var(--vc-accent)] text-[11px] text-[var(--vc-text-muted)] hover:text-[var(--vc-accent)] flex items-center justify-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Column
            </button>
          )}
        </div>
      )}
    </div>
  );
}
