"use client";

import React, { useState } from "react";
import type { SubTaskItem, TaskPriority } from "@velocanvas/sync";
import { Calendar, Check, Plus, Tag, Trash2, User, X } from "lucide-react";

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

interface TaskDetailModalProps {
  task: TaskDetailDraft | null;
  onClose: () => void;
  onChange: (updated: TaskDetailDraft) => void;
  onDelete?: () => void;
}

export function TaskDetailModal({ task, onClose, onChange, onDelete }: TaskDetailModalProps) {
  const [subDraft, setSubDraft] = useState("");
  const [tagDraft, setTagDraft] = useState("");

  if (!task) return null;

  const doneSubs = task.subtasks.filter((s) => s.done).length;
  const subPct = task.subtasks.length === 0 ? 0 : Math.round((doneSubs / task.subtasks.length) * 100);

  const addSubtask = () => {
    const text = subDraft.trim();
    if (!text) return;
    onChange({
      ...task,
      subtasks: [...task.subtasks, { id: crypto.randomUUID().slice(0, 8), text, done: false }],
    });
    setSubDraft("");
  };

  const addTag = () => {
    const clean = tagDraft.trim().replace(/^#/, "");
    if (!clean || task.tags.includes(clean)) return;
    onChange({ ...task, tags: [...task.tags, clean] });
    setTagDraft("");
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="vc-animate-pop w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden text-slate-100"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-slate-900/80">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onChange({ ...task, done: !task.done })}
              className={`w-5 h-5 rounded-md flex items-center justify-center border transition-colors ${
                task.done
                  ? "bg-emerald-500 border-emerald-400 text-slate-950"
                  : "border-slate-500 hover:border-sky-400 bg-slate-950"
              }`}
            >
              {task.done && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </button>
            <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded-md bg-slate-800 text-sky-300">
              {task.sourceLabel}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {onDelete && (
              <button
                type="button"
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
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Title */}
          <input
            type="text"
            value={task.title}
            onChange={(e) => onChange({ ...task, title: e.target.value })}
            placeholder="Task title..."
            className={`w-full bg-transparent text-lg font-bold outline-none ${
              task.done ? "line-through text-slate-500" : "text-white"
            }`}
          />

          {/* Metadata Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-[10px] uppercase tracking-wider text-slate-400">Priority</label>
              <div className="grid grid-cols-3 gap-1">
                {(["low", "med", "high"] as TaskPriority[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onChange({ ...task, priority: p })}
                    className={`py-1.5 rounded-lg text-[10px] uppercase font-bold border transition-colors ${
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
              <label className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
                <Calendar className="w-3 h-3" />
                Due Date
              </label>
              <input
                type="date"
                value={task.dueDate}
                onChange={(e) => onChange({ ...task, dueDate: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-500"
              />
            </div>

            <div className="space-y-1">
              <label className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-slate-400">
                <User className="w-3 h-3" />
                Assignee
              </label>
              <input
                type="text"
                value={task.assignee}
                onChange={(e) => onChange({ ...task, assignee: e.target.value })}
                placeholder="Unassigned"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-500"
              />
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <label className="text-[10px] uppercase tracking-wider text-slate-400">
              Notes & Context
            </label>
            <textarea
              rows={3}
              value={task.notes}
              onChange={(e) => onChange({ ...task, notes: e.target.value })}
              placeholder="Add acceptance criteria, links, or details..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs leading-relaxed text-slate-200 outline-none focus:border-sky-500 resize-none"
            />
          </div>

          {/* Subtasks */}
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
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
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
                    onClick={() =>
                      onChange({
                        ...task,
                        subtasks: task.subtasks.map((s) =>
                          s.id === st.id ? { ...s, done: !s.done } : s
                        ),
                      })
                    }
                    className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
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
                  <button
                    type="button"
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
                </div>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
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
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          </div>

          {/* Tags */}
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
                  <button
                    type="button"
                    onClick={() => onChange({ ...task, tags: task.tags.filter((x) => x !== tg) })}
                    className="hover:text-white"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </span>
              ))}
              <input
                type="text"
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addTag();
                }}
                placeholder="+ tag"
                className="w-24 bg-slate-950 border border-slate-800 rounded-full px-2.5 py-0.5 text-[11px] text-slate-200 outline-none focus:border-sky-500"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
