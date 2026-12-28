"use client";

import React, { useRef, useState } from "react";
import type { SubTaskItem, TaskPriority } from "@velocanvas/sync";
import { Calendar, Check, Plus, Tag, Trash2, User, X } from "lucide-react";
import { useFocusTrap } from "../hooks/useFocusTrap";

export interface TaskDetailDraft {
  sourceLabel: string;
  title: string;
  done: boolean;
  priority: TaskPriority;
  notes: string;
  dueDate: string;
  assignee: string;
  subtasks: SubTaskItem[];
  tags: string[];
}

export interface TaskDetailModalProps {
  task: TaskDetailDraft | null;
  readOnly?: boolean;
  onClose: () => void;
  onChange: (updated: TaskDetailDraft) => void;
  onDelete?: () => void;
}

export function TaskDetailModal({
  task,
  readOnly = false,
  onClose,
  onChange,
  onDelete,
}: TaskDetailModalProps) {
  const [subDraft, setSubDraft] = useState("");
  const [tagDraft, setTagDraft] = useState("");
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useFocusTrap(Boolean(task), dialogRef, onClose);

  if (!task) return null;

  const doneSubs = task.subtasks.filter((s) => s.done).length;
  const subPct = task.subtasks.length === 0 ? 0 : Math.round((doneSubs / task.subtasks.length) * 100);

  const addSubtask = () => {
    if (readOnly) return;
    const text = subDraft.trim();
    if (!text) return;
    onChange({
      ...task,
      subtasks: [...task.subtasks, { id: crypto.randomUUID().slice(0, 8), text, done: false }],
    });
    setSubDraft("");
  };

  const addTag = () => {
    if (readOnly) return;
    const clean = tagDraft.trim().replace(/^#/, "");
    if (!clean || task.tags.includes(clean)) return;
    onChange({ ...task, tags: [...task.tags, clean] });
    setTagDraft("");
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-detail-title"
        className="vc-animate-pop w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden text-slate-100"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-slate-900/80">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={readOnly}
              aria-pressed={task.done}
              aria-label={task.done ? "Mark task incomplete" : "Mark task complete"}
              onClick={() => onChange({ ...task, done: !task.done })}
              className={`w-5 h-5 rounded-md flex items-center justify-center border transition-colors disabled:opacity-60 ${
                task.done
                  ? "bg-emerald-500 border-emerald-400 text-slate-950"
                  : "border-slate-500 hover:border-sky-400 bg-slate-950"
              }`}
            >
              {task.done && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </button>
            <span
              id="task-detail-title"
              className="text-[11px] font-mono uppercase px-2 py-0.5 rounded-md bg-slate-800 text-sky-300"
            >
              {task.sourceLabel}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {onDelete && !readOnly && (
              <button
                type="button"
                aria-label="Delete task"
                onClick={() => {
                  onDelete();
                  onClose();
                }}
                className="p-1.5 rounded-lg hover:bg-rose-500/20 text-rose-400"
                title="Delete task"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              aria-label="Close task details"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
          <input
            type="text"
            aria-label="Task title"
            readOnly={readOnly}
            disabled={readOnly}
            value={task.title}
            onChange={(e) => onChange({ ...task, title: e.target.value })}
            placeholder="Task title..."
            className={`w-full bg-transparent text-lg font-bold outline-none disabled:cursor-default ${
              task.done ? "line-through text-slate-500" : "text-white"
            }`}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-[10px] uppercase tracking-wider text-slate-400">Priority</label>
              <div className="grid grid-cols-3 gap-1" role="group" aria-label="Task priority">
                {(["low", "med", "high"] as TaskPriority[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    disabled={readOnly}
                    aria-pressed={task.priority === p}
                    onClick={() => onChange({ ...task, priority: p })}
                    className={`py-1.5 rounded-lg text-[10px] uppercase font-bold border transition-colors disabled:opacity-60 ${
                      task.priority === p
                        ? p === "high"
                          ? "bg-rose-500/20 border-rose-400 text-rose-300"
                          : p === "med"
                            ? "bg-amber-500/20 border-amber-400 text-amber-300"
                            : "bg-slate-700 border-slate-500 text-white"
                        : "bg-slate-950 border-slate-800 text-slate-400"
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="task-detail-due"
                className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400"
              >
                <Calendar className="w-3 h-3" />
                Due Date
              </label>
              <input
                id="task-detail-due"
                type="date"
                readOnly={readOnly}
                disabled={readOnly}
                value={task.dueDate}
                onChange={(e) => onChange({ ...task, dueDate: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-500 disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="task-detail-assignee"
                className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400"
              >
                <User className="w-3 h-3" />
                Assignee
              </label>
              <input
                id="task-detail-assignee"
                type="text"
                readOnly={readOnly}
                disabled={readOnly}
                value={task.assignee}
                onChange={(e) => onChange({ ...task, assignee: e.target.value })}
                placeholder="Unassigned"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-500 disabled:opacity-60"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="task-detail-notes"
              className="text-[10px] uppercase tracking-wider text-slate-400"
            >
              Notes &amp; Context
            </label>
            <textarea
              id="task-detail-notes"
              rows={3}
              readOnly={readOnly}
              disabled={readOnly}
              value={task.notes}
              onChange={(e) => onChange({ ...task, notes: e.target.value })}
              placeholder="Add acceptance criteria, links, or details..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs leading-relaxed text-slate-200 outline-none focus:border-sky-500 resize-none disabled:opacity-60"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[10px] uppercase tracking-wider text-slate-400">
                Subtasks ({doneSubs}/{task.subtasks.length})
              </label>
              {task.subtasks.length > 0 && (
                <span className="text-[10px] font-mono text-emerald-400">{subPct}%</span>
              )}
            </div>
            {task.subtasks.length > 0 && (
              <div
                role="progressbar"
                aria-valuenow={subPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Subtask progress"
                className="h-1.5 rounded-full bg-slate-800 overflow-hidden"
              >
                <div
                  className="h-full bg-emerald-400 transition-all duration-300"
                  style={{ width: `${subPct}%` }}
                />
              </div>
            )}
            <div className="space-y-1.5">
              {task.subtasks.map((st) => (
                <div
                  key={st.id}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800"
                >
                  <button
                    type="button"
                    disabled={readOnly}
                    aria-pressed={st.done}
                    aria-label={st.done ? `Uncheck subtask ${st.text}` : `Complete subtask ${st.text}`}
                    onClick={() =>
                      onChange({
                        ...task,
                        subtasks: task.subtasks.map((s) =>
                          s.id === st.id ? { ...s, done: !s.done } : s
                        ),
                      })
                    }
                    className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 disabled:opacity-60 ${
                      st.done
                        ? "bg-emerald-500 border-emerald-400 text-slate-950"
                        : "border-slate-600"
                    }`}
                  >
                    {st.done && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </button>
                  <span
                    className={`flex-1 text-xs ${
                      st.done ? "line-through text-slate-500" : "text-slate-200"
                    }`}
                  >
                    {st.text}
                  </span>
                  {!readOnly && (
                    <button
                      type="button"
                      aria-label={`Remove subtask ${st.text}`}
                      onClick={() =>
                        onChange({
                          ...task,
                          subtasks: task.subtasks.filter((s) => s.id !== st.id),
                        })
                      }
                      className="p-0.5 text-slate-500 hover:text-rose-400"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {!readOnly && (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label="New subtask"
                  value={subDraft}
                  onChange={(e) => setSubDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") addSubtask();
                  }}
                  placeholder="Add a subtask..."
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={addSubtask}
                  aria-label="Add subtask"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
              <Tag className="w-3 h-3" />
              Tags
            </label>
            <div className="flex flex-wrap gap-1.5">
              {task.tags.map((tg) => (
                <span
                  key={tg}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/30 text-[11px] text-sky-300"
                >
                  #{tg}
                  {!readOnly && (
                    <button
                      type="button"
                      aria-label={`Remove tag ${tg}`}
                      onClick={() => onChange({ ...task, tags: task.tags.filter((x) => x !== tg) })}
                      className="hover:text-white"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                </span>
              ))}
              {!readOnly && (
                <input
                  type="text"
                  aria-label="Add tag"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") addTag();
                  }}
                  placeholder="+ tag"
                  className="w-24 bg-slate-950 border border-slate-800 rounded-full px-2.5 py-0.5 text-[11px] text-slate-200 outline-none focus:border-sky-500"
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
