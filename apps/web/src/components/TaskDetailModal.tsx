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
      data-wheel-trap="true"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[var(--vc-z-modal)] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-detail-title"
        className="vc-animate-pop w-full max-w-lg rounded-2xl os-popover border shadow-2xl overflow-hidden os-text-primary"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--vc-border)] bg-[var(--vc-surface-elevated)]">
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
                  : "border-[var(--vc-border-strong)] hover:border-[var(--vc-accent)] bg-[var(--vc-surface)]"
              }`}
            >
              {task.done && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </button>
            <span
              id="task-detail-title"
              className="text-[11px] font-mono uppercase px-2 py-0.5 rounded-md bg-[var(--vc-surface-hover)] text-[var(--vc-accent)]"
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
                className="p-1.5 rounded-lg hover:bg-rose-500/20 text-[var(--vc-danger)]"
                title="Delete task"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              aria-label="Close task details"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-[var(--vc-surface-hover)] os-text-muted hover:text-[var(--vc-text)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          data-wheel-trap="true"
          className="p-5 space-y-5 max-h-[75vh] overflow-y-auto overscroll-contain"
        >
          <input
            type="text"
            aria-label="Task title"
            readOnly={readOnly}
            disabled={readOnly}
            value={task.title}
            onChange={(e) => onChange({ ...task, title: e.target.value })}
            placeholder="Task title..."
            className={`w-full bg-transparent text-lg font-bold outline-none disabled:cursor-default ${
              task.done ? "line-through os-text-muted" : "os-text-primary"
            }`}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-[10px] uppercase tracking-wider os-text-muted">Priority</label>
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
                          ? "bg-rose-500/20 border-rose-400 text-rose-400"
                          : p === "med"
                            ? "bg-amber-500/20 border-amber-400 text-amber-400"
                            : "bg-[var(--vc-surface-hover)] border-[var(--vc-border-strong)] os-text-primary"
                        : "bg-[var(--vc-surface)] border-[var(--vc-border)] os-text-muted"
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
                className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider os-text-muted"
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
                className="w-full bg-[var(--vc-surface)] border border-[var(--vc-border)] rounded-lg px-2.5 py-1.5 text-xs os-text-primary outline-none focus:border-[var(--vc-accent)] disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="task-detail-assignee"
                className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider os-text-muted"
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
                className="w-full bg-[var(--vc-surface)] border border-[var(--vc-border)] rounded-lg px-2.5 py-1.5 text-xs os-text-primary outline-none focus:border-[var(--vc-accent)] disabled:opacity-60"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="task-detail-notes"
              className="text-[10px] uppercase tracking-wider os-text-muted"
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
              className="w-full bg-[var(--vc-surface)] border border-[var(--vc-border)] rounded-xl p-3 text-xs leading-relaxed os-text-primary outline-none focus:border-[var(--vc-accent)] resize-none disabled:opacity-60"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[10px] uppercase tracking-wider os-text-muted">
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
                className="h-1.5 rounded-full bg-[var(--vc-surface-hover)] overflow-hidden"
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
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--vc-surface)] border border-[var(--vc-border)]"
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
                        : "border-[var(--vc-border-strong)]"
                    }`}
                  >
                    {st.done && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </button>
                  <span
                    className={`flex-1 text-xs ${
                      st.done ? "line-through os-text-muted" : "os-text-primary"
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
                      className="p-0.5 os-text-muted hover:text-[var(--vc-danger)]"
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
                  className="flex-1 bg-[var(--vc-surface)] border border-[var(--vc-border)] rounded-lg px-2.5 py-1.5 text-xs os-text-primary outline-none focus:border-[var(--vc-accent)]"
                />
                <button
                  type="button"
                  onClick={addSubtask}
                  aria-label="Add subtask"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg os-surface-btn border text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider os-text-muted">
              <Tag className="w-3 h-3" />
              Tags
            </label>
            <div className="flex flex-wrap gap-1.5">
              {task.tags.map((tg) => (
                <span
                  key={tg}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/30 text-[11px] text-[var(--vc-accent)]"
                >
                  #{tg}
                  {!readOnly && (
                    <button
                      type="button"
                      aria-label={`Remove tag ${tg}`}
                      onClick={() => onChange({ ...task, tags: task.tags.filter((x) => x !== tg) })}
                      className="hover:text-[var(--vc-text)]"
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
                  className="w-24 bg-[var(--vc-surface)] border border-[var(--vc-border)] rounded-full px-2.5 py-0.5 text-[11px] os-text-primary outline-none focus:border-[var(--vc-accent)]"
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
