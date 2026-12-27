"use client";

import React, { useState } from "react";
import type { ChecklistItem, ChecklistNodeData, TaskPriority } from "@velocanvas/sync";
import { Calendar, Check, FileText, Plus, Trash2, User } from "lucide-react";

export interface ChecklistNodeProps {
  node: ChecklistNodeData;
  onPatch: (id: string, patch: Partial<ChecklistNodeData>) => void;
  onInspectTask?: (nodeId: string, itemId: string) => void;
  readOnly?: boolean;
}

const PRIORITY_DOT: Record<TaskPriority, string> = {
  low: "bg-slate-500",
  med: "bg-amber-400",
  high: "bg-rose-400",
};

export function ChecklistNode({
  node,
  onPatch,
  onInspectTask,
  readOnly = false,
}: ChecklistNodeProps) {
  const [draft, setDraft] = useState("");
  const [draftPriority, setDraftPriority] = useState<TaskPriority>("med");

  const doneCount = node.items.filter((i) => i.done).length;
  const totalCount = node.items.length;
  const pct = totalCount === 0 ? 0 : Math.round((doneCount / totalCount) * 100);

  const addItem = () => {
    if (readOnly) return;
    const text = draft.trim();
    if (!text) return;
    const next: ChecklistItem = {
      id: crypto.randomUUID(),
      text,
      done: false,
      priority: draftPriority,
      notes: "",
      subtasks: [],
    };
    onPatch(node.id, { items: [...node.items, next] });
    setDraft("");
  };

  const toggleItem = (itemId: string) => {
    if (readOnly) return;
    onPatch(node.id, {
      items: node.items.map((item) =>
        item.id === itemId ? { ...item, done: !item.done } : item
      ),
    });
  };

  const clearCompleted = () => {
    if (readOnly) return;
    onPatch(node.id, { items: node.items.filter((i) => !i.done) });
  };

  return (
    <div className="flex flex-col h-full bg-slate-950/80 text-slate-100">
      {/* Spacious Progress Header */}
      <div className="px-3.5 py-2.5 border-b border-slate-800/80 bg-slate-900/50 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-slate-300">
            {doneCount} of {totalCount} done
          </span>
          <div className="flex items-center gap-2">
            <span className="font-mono text-emerald-400 font-semibold">{pct}%</span>
            {doneCount > 0 && !readOnly && (
              <button
                type="button"
                onClick={clearCompleted}
                aria-label="Clear completed checklist items"
                title="Clear completed items"
                className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
              >
                <Trash2 className="w-2.5 h-2.5" />
                Clear
              </button>
            )}
          </div>
        </div>
        <div
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${node.title || "Checklist"} completion`}
          className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden"
        >
          <div
            className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Items */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
        {node.items.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500 italic">
            {readOnly ? "No tasks in this list" : "Add a task below — click any task for details"}
          </div>
        ) : (
          node.items.map((item) => {
            const prio = item.priority ?? "med";
            const subTotal = item.subtasks?.length ?? 0;
            const subDone = item.subtasks?.filter((s) => s.done).length ?? 0;
            const hasMeta = Boolean(item.dueDate || item.assignee || item.notes || subTotal > 0);
            return (
              <div
                key={item.id}
                className={`group/item flex items-start gap-2 px-2.5 py-2 rounded-xl border transition-all ${
                  item.done
                    ? "bg-slate-900/35 border-slate-800/50 opacity-65"
                    : "bg-slate-900/90 border-slate-800 hover:border-sky-500/40"
                }`}
              >
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => toggleItem(item.id)}
                  aria-label={item.done ? `Uncheck ${item.text}` : `Complete ${item.text}`}
                  aria-pressed={item.done}
                  className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors disabled:opacity-60 ${
                    item.done
                      ? "bg-emerald-500 border-emerald-400 text-slate-950"
                      : "border-slate-600 hover:border-sky-400 bg-slate-950"
                  }`}
                >
                  {item.done && <Check className="w-3 h-3 stroke-[3]" />}
                </button>

                <button
                  type="button"
                  onClick={() => onInspectTask?.(node.id, item.id)}
                  aria-label={`Inspect task: ${item.text}`}
                  className="flex-1 min-w-0 text-left space-y-1"
                  title="Click to open task details, notes & subtasks"
                >
                  <div className="flex items-center gap-1.5">
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${PRIORITY_DOT[prio]}`} />
                    <span
                      className={`text-xs leading-snug truncate ${
                        item.done ? "line-through text-slate-500" : "text-slate-100"
                      }`}
                    >
                      {item.text}
                    </span>
                  </div>
                  {hasMeta && (
                    <div className="flex items-center gap-2 text-[10px] text-slate-400 pl-3 flex-wrap">
                      {item.dueDate && (
                        <span className="inline-flex items-center gap-0.5">
                          <Calendar className="w-2.5 h-2.5 text-sky-400" />
                          {item.dueDate}
                        </span>
                      )}
                      {item.assignee && (
                        <span className="inline-flex items-center gap-0.5">
                          <User className="w-2.5 h-2.5 text-violet-400" />
                          {item.assignee}
                        </span>
                      )}
                      {subTotal > 0 && (
                        <span className="font-mono text-emerald-400">
                          {subDone}/{subTotal}
                        </span>
                      )}
                      {item.notes && <FileText className="w-2.5 h-2.5 text-slate-400" />}
                    </div>
                  )}
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Add Item Bar */}
      {!readOnly && (
        <div className="p-2.5 border-t border-slate-800/80 bg-slate-900/60 flex items-center gap-1.5">
          <select
            value={draftPriority}
            aria-label="New task priority"
            onChange={(e) => setDraftPriority(e.target.value as TaskPriority)}
            className="bg-slate-950 border border-slate-800 rounded-lg px-1.5 py-1 text-[10px] uppercase font-bold text-slate-300 outline-none"
          >
            <option value="high">High</option>
            <option value="med">Med</option>
            <option value="low">Low</option>
          </select>
          <input
            type="text"
            value={draft}
            aria-label="New checklist task"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") addItem();
            }}
            placeholder="Add task..."
            className="flex-1 min-w-0 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-100 outline-none focus:border-sky-500"
          />
          <button
            type="button"
            onClick={addItem}
            aria-label="Add checklist task"
            className="p-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 shrink-0"
            title="Add task"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
