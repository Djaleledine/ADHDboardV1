"use client";

import React, { useMemo, useState } from "react";
import type {
  CanvasNode,
  ChecklistNodeData,
  KanbanNodeData,
  MarkdownNodeData,
  TaskPriority,
} from "@velocanvas/sync";
import { Calendar, Check, CheckSquare, Compass, Eye, FileText, ListChecks, Plus, X } from "lucide-react";

export interface TaskModeDrawerProps {
  open: boolean;
  nodes: CanvasNode[];
  focusCanvas: boolean;
  readOnly?: boolean;
  onToggleFocusCanvas: () => void;
  onClose: () => void;
  onPatchNode: (id: string, patch: Partial<CanvasNode>) => void;
  onQuickAddTask: (text: string, priority: TaskPriority) => void;
  onJumpToNode: (node: CanvasNode) => void;
  onInspectChecklistTask: (nodeId: string, itemId: string) => void;
  onInspectKanbanCard: (nodeId: string, colId: string, cardId: string) => void;
}

interface UnifiedTask {
  key: string;
  nodeId: string;
  nodeTitle: string;
  source: "checklist" | "markdown" | "kanban";
  text: string;
  done: boolean;
  priority?: TaskPriority;
  meta?: string;
  dueDate?: string;
  subtaskSummary?: string;
  hasNotes?: boolean;
  toggle: () => void;
  inspect?: () => void;
}

type FilterMode = "all" | "open" | "done" | "high";

export function TaskModeDrawer({
  open,
  nodes,
  focusCanvas,
  readOnly = false,
  onToggleFocusCanvas,
  onClose,
  onPatchNode,
  onQuickAddTask,
  onJumpToNode,
  onInspectChecklistTask,
  onInspectKanbanCard,
}: TaskModeDrawerProps) {
  const [filter, setFilter] = useState<FilterMode>("all");
  const [quickText, setQuickText] = useState("");
  const [quickPrio, setQuickPrio] = useState<TaskPriority>("med");

  const nodesById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const tasks = useMemo<UnifiedTask[]>(() => {
    const out: UnifiedTask[] = [];
    for (const node of nodes) {
      if (node.type === "checklist") {
        const cl = node as ChecklistNodeData;
        for (const item of cl.items) {
          const subTotal = item.subtasks?.length ?? 0;
          const subDone = item.subtasks?.filter((s) => s.done).length ?? 0;
          out.push({
            key: `cl:${cl.id}:${item.id}`,
            nodeId: cl.id,
            nodeTitle: cl.title,
            source: "checklist",
            text: item.text,
            done: item.done,
            priority: item.priority,
            dueDate: item.dueDate,
            subtaskSummary: subTotal > 0 ? `${subDone}/${subTotal}` : undefined,
            hasNotes: Boolean(item.notes?.trim()),
            toggle: () => {
              if (readOnly) return;
              onPatchNode(cl.id, {
                items: cl.items.map((it) =>
                  it.id === item.id ? { ...it, done: !it.done } : it
                ),
              });
            },
            inspect: () => onInspectChecklistTask(cl.id, item.id),
          });
        }
      } else if (node.type === "markdown") {
        const md = node as MarkdownNodeData;
        const lines = md.markdown.split("\n");
        lines.forEach((line, idx) => {
          const isOpen = line.startsWith("- [ ] ");
          const isDone = line.startsWith("- [x] ") || line.startsWith("- [X] ");
          if (!isOpen && !isDone) return;
          out.push({
            key: `md:${md.id}:${idx}`,
            nodeId: md.id,
            nodeTitle: md.title,
            source: "markdown",
            text: line.slice(6),
            done: isDone,
            toggle: () => {
              if (readOnly) return;
              const nextLines = md.markdown.split("\n");
              if (nextLines[idx]?.startsWith("- [ ] ")) {
                nextLines[idx] = `- [x] ${nextLines[idx]!.slice(6)}`;
              } else if (nextLines[idx]) {
                nextLines[idx] = `- [ ] ${nextLines[idx]!.slice(6)}`;
              }
              onPatchNode(md.id, { markdown: nextLines.join("\n") });
            },
          });
        });
      } else if (node.type === "kanban") {
        const kb = node as KanbanNodeData;
        for (const col of kb.columns) {
          for (const card of col.cards) {
            const isDoneCol = /done|shipped|complete/i.test(col.title);
            const done = card.done ?? isDoneCol;
            const subTotal = card.subtasks?.length ?? 0;
            const subDone = card.subtasks?.filter((s) => s.done).length ?? 0;
            out.push({
              key: `kb:${kb.id}:${col.id}:${card.id}`,
              nodeId: kb.id,
              nodeTitle: kb.title,
              source: "kanban",
              text: card.title,
              done,
              priority: card.priority,
              meta: col.title,
              dueDate: card.dueDate,
              subtaskSummary: subTotal > 0 ? `${subDone}/${subTotal}` : undefined,
              hasNotes: Boolean(card.notes?.trim()),
              toggle: () => {
                if (readOnly) return;
                onPatchNode(kb.id, {
                  columns: kb.columns.map((c) =>
                    c.id === col.id
                      ? {
                          ...c,
                          cards: c.cards.map((cd) =>
                            cd.id === card.id ? { ...cd, done: !done } : cd
                          ),
                        }
                      : c
                  ),
                });
              },
              inspect: () => onInspectKanbanCard(kb.id, col.id, card.id),
            });
          }
        }
      }
    }
    return out;
  }, [nodes, readOnly, onPatchNode, onInspectChecklistTask, onInspectKanbanCard]);

  if (!open) return null;

  const total = tasks.length;
  const completed = tasks.filter((t) => t.done).length;
  const openCount = total - completed;
  const pct = total === 0 ? 0 : Math.round((completed / total) * 100);

  const filtered = tasks.filter((t) => {
    if (filter === "open") return !t.done;
    if (filter === "done") return t.done;
    if (filter === "high") return t.priority === "high" && !t.done;
    return true;
  });

  const handleQuickAdd = () => {
    if (readOnly) return;
    const trimmed = quickText.trim();
    if (!trimmed) return;
    onQuickAddTask(trimmed, quickPrio);
    setQuickText("");
  };

  return (
    <aside
      aria-label="Task Mode drawer"
      data-wheel-trap="true"
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed left-[72px] top-[calc(var(--vc-topbar-h,64px)+0.75rem)] bottom-6 z-[var(--vc-z-drawer)] w-[340px] flex flex-col rounded-2xl os-popover backdrop-blur-xl border shadow-2xl os-text-primary overflow-hidden vc-animate-slide-left"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--vc-border)] bg-[var(--vc-surface)]">
        <div className="flex items-center gap-2">
          <CheckSquare className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          <h2 className="text-xs font-bold tracking-tight os-text-primary">Task Mode</h2>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400">
            {openCount} open
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={focusCanvas}
            aria-label="Dim non-task cards on canvas"
            onClick={onToggleFocusCanvas}
            title="Dim non-task cards on canvas"
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-semibold transition-colors ${
              focusCanvas
                ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                : "os-surface-btn os-text-muted hover:text-[var(--vc-text)]"
            }`}
          >
            <Eye className="w-3 h-3" aria-hidden="true" />
            Focus
          </button>
          <button
            type="button"
            aria-label="Close Task Mode drawer"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[var(--vc-surface-hover)] os-text-muted hover:text-[var(--vc-text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Board-wide Progress */}
      <div className="px-4 py-3 border-b border-[var(--vc-border)] space-y-2.5 bg-[var(--vc-surface-elevated)]">
        <div className="flex items-center justify-between text-[11px]">
          <span className="os-text-muted">
            Board Progress ({completed}/{total})
          </span>
          <span className="font-mono font-semibold text-emerald-400">{pct}%</span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Board task progress"
          className="h-2 w-full rounded-full bg-[var(--vc-surface-hover)] overflow-hidden"
        >
          <div
            className="h-full bg-gradient-to-r from-sky-400 via-teal-400 to-emerald-400 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* Filter Pills */}
        <div className="grid grid-cols-4 gap-1.5 pt-0.5" role="group" aria-label="Task filter">
          {(["all", "open", "done", "high"] as FilterMode[]).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              style={
                filter === f
                  ? {
                      backgroundColor: "color-mix(in srgb, var(--vc-accent) 16%, transparent)",
                      borderColor: "color-mix(in srgb, var(--vc-accent) 45%, transparent)",
                    }
                  : undefined
              }
              className={`py-1 rounded-lg text-[10px] font-semibold uppercase tracking-wide border transition-colors ${
                filter === f
                  ? "text-[var(--vc-accent)]"
                  : "bg-[var(--vc-surface)] os-text-muted hover:text-[var(--vc-text)] border-[var(--vc-border)]"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Quick Add */}
      {!readOnly && (
        <div className="px-3.5 py-2.5 border-b border-[var(--vc-border)] flex items-center gap-2 bg-[var(--vc-surface)]">
          <select
            aria-label="New task priority"
            value={quickPrio}
            onChange={(e) => setQuickPrio(e.target.value as TaskPriority)}
            className="bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)] rounded-lg px-2 py-1.5 text-[10px] uppercase font-bold os-text-primary outline-none"
          >
            <option value="high">High</option>
            <option value="med">Med</option>
            <option value="low">Low</option>
          </select>
          <input
            type="text"
            aria-label="Quick-add task"
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleQuickAdd();
            }}
            placeholder="Quick-add task to board..."
            className="flex-1 min-w-0 bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)] rounded-lg px-2.5 py-1.5 text-xs os-text-primary outline-none focus:border-[var(--vc-accent)]"
          />
          <button
            type="button"
            aria-label="Add task"
            onClick={handleQuickAdd}
            className="p-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950"
            title="Add task"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Unified Task List */}
      <div
        data-wheel-trap="true"
        className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-2"
      >
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs os-text-muted">
            No tasks match this filter.
          </div>
        ) : (
          filtered.map((task) => {
            const targetNode = nodesById.get(task.nodeId);
            return (
              <div
                key={task.key}
                onClick={() => task.inspect?.()}
                className={`group flex items-start gap-2.5 p-2.5 rounded-xl border transition-all ${
                  task.inspect ? "cursor-pointer" : ""
                } ${
                  task.done
                    ? "bg-[var(--vc-surface-elevated)] border-[var(--vc-border)] opacity-65"
                    : "bg-[var(--vc-surface)] border-[var(--vc-border)] hover:border-[var(--vc-accent)]"
                }`}
              >
                <button
                  type="button"
                  disabled={readOnly}
                  aria-pressed={task.done}
                  aria-label={task.done ? `Reopen ${task.text}` : `Complete ${task.text}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    task.toggle();
                  }}
                  className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors disabled:opacity-60 ${
                    task.done
                      ? "bg-emerald-500 border-emerald-400 text-slate-950"
                      : "border-[var(--vc-border-strong)] hover:border-[var(--vc-accent)] bg-[var(--vc-surface-elevated)]"
                  }`}
                >
                  {task.done && <Check className="w-3 h-3 stroke-[3]" />}
                </button>
                <div className="flex-1 min-w-0">
                  <p
                    className={`text-xs leading-snug ${
                      task.done ? "line-through os-text-muted" : "os-text-primary"
                    }`}
                  >
                    {task.text}
                  </p>
                  <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                    <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-[var(--vc-surface-elevated)] text-[var(--vc-accent)]">
                      {task.source}
                    </span>
                    <span className="text-[10px] os-text-muted truncate max-w-[115px]">
                      {task.nodeTitle}
                    </span>
                    {task.meta && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--vc-surface-elevated)] os-text-muted">
                        {task.meta}
                      </span>
                    )}
                    {task.priority === "high" && !task.done && (
                      <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400">
                        high
                      </span>
                    )}
                    {task.dueDate && (
                      <span className="inline-flex items-center gap-0.5 text-[9px] text-[var(--vc-accent)]">
                        <Calendar className="w-2.5 h-2.5" />
                        {task.dueDate}
                      </span>
                    )}
                    {task.subtaskSummary && (
                      <span className="inline-flex items-center gap-0.5 text-[9px] text-emerald-400">
                        <ListChecks className="w-2.5 h-2.5" />
                        {task.subtaskSummary}
                      </span>
                    )}
                    {task.hasNotes && <FileText className="w-2.5 h-2.5 os-text-muted" />}
                  </div>
                </div>
                {targetNode && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onJumpToNode(targetNode);
                    }}
                    title={`Jump to ${targetNode.title}`}
                    className="p-1.5 rounded-lg os-text-muted hover:text-[var(--vc-accent)] hover:bg-[var(--vc-surface-hover)] shrink-0"
                  >
                    <Compass className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
