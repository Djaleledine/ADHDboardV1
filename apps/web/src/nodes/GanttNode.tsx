"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GanttNodeData, GanttTaskItem } from "@velocanvas/sync";
import {
  CalendarDays,
  Diamond,
  GitBranch,
  Link2,
  Plus,
  Send,
  Trash2,
  User,
} from "lucide-react";
import { useTransfer } from "../components/dataflow/TransferContext";
import { sanitizeVariableName } from "../dataflow/errors";

export interface GanttNodeProps {
  node: GanttNodeData;
  onPatch: (patch: Partial<GanttNodeData>) => void;
  readOnly?: boolean;
}

const MS_PER_DAY = 86_400_000;
const ROW_HEIGHT = 48;
const HEADER_HEIGHT = 36;
const BAR_HEIGHT = 24;

const SCALE_PX_PER_DAY: Record<GanttNodeData["zoomScale"], number> = {
  day: 36,
  week: 16,
  month: 6,
};

const TASK_COLORS = [
  "#38bdf8",
  "#34d399",
  "#a78bfa",
  "#fbbf24",
  "#f472b6",
  "#fb923c",
];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatIsoDay(epochDay: number): string {
  const d = new Date(epochDay * MS_PER_DAY);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function todayEpochDay(): number {
  const now = new Date();
  return Math.floor(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / MS_PER_DAY);
}

function parseIsoDay(raw: string, fallback: number): number {
  if (typeof raw !== "string") return fallback;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim());
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const ms = Date.UTC(year, month, day);
    if (Number.isFinite(ms)) return Math.floor(ms / MS_PER_DAY);
  }
  const parsed = Date.parse(raw);
  if (Number.isFinite(parsed)) return Math.floor(parsed / MS_PER_DAY);
  return fallback;
}

function shortDateLabel(epochDay: number, includeYear = false): string {
  const d = new Date(epochDay * MS_PER_DAY);
  const month = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  if (includeYear) {
    return `${month} ${String(d.getUTCFullYear()).slice(2)}`;
  }
  return `${month} ${d.getUTCDate()}`;
}

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function anchorFromEvent(e: React.MouseEvent<HTMLButtonElement>): { x: number; y: number } {
  const rect = e.currentTarget.getBoundingClientRect();
  return { x: rect.right + 8, y: rect.top };
}

/**
 * Cascades downstream date shifts when an upstream task moves or extends past
 * a dependent task's startDate. Uses a visited guard to prevent dependency cycles.
 */
function cascadeDependentShifts(
  tasks: GanttTaskItem[],
  movedTaskId: string
): GanttTaskItem[] {
  const next = tasks.map((t) => ({ ...t }));
  const indexById = new Map<string, number>();
  const dependentsById = new Map<string, string[]>();

  for (let i = 0; i < next.length; i += 1) {
    const task = next[i]!;
    indexById.set(task.id, i);
    if (Array.isArray(task.dependsOn)) {
      for (const depId of task.dependsOn) {
        const list = dependentsById.get(depId) ?? [];
        list.push(task.id);
        dependentsById.set(depId, list);
      }
    }
  }

  const today = todayEpochDay();
  const queue: string[] = [movedTaskId];
  const visitedCount = new Map<string, number>();
  const maxVisits = Math.max(4, next.length * 2);

  while (queue.length > 0) {
    const upstreamId = queue.shift()!;
    const visits = (visitedCount.get(upstreamId) ?? 0) + 1;
    if (visits > maxVisits) continue;
    visitedCount.set(upstreamId, visits);

    const upstreamIdx = indexById.get(upstreamId);
    if (upstreamIdx === undefined) continue;
    const upstream = next[upstreamIdx]!;
    const upstreamStart = parseIsoDay(upstream.startDate, today);
    const upstreamEnd = Math.max(upstreamStart, parseIsoDay(upstream.endDate, upstreamStart));
    const minDependentStart = upstream.milestone ? upstreamEnd : upstreamEnd + 1;

    const dependents = dependentsById.get(upstreamId);
    if (!dependents) continue;

    for (const depId of dependents) {
      const depIdx = indexById.get(depId);
      if (depIdx === undefined) continue;
      const dep = next[depIdx]!;
      const depStart = parseIsoDay(dep.startDate, today);
      const depEnd = Math.max(depStart, parseIsoDay(dep.endDate, depStart));
      const duration = Math.max(0, depEnd - depStart);

      if (depStart < minDependentStart) {
        const newStart = minDependentStart;
        const newEnd = dep.milestone ? newStart : newStart + duration;
        next[depIdx] = {
          ...dep,
          startDate: formatIsoDay(newStart),
          endDate: formatIsoDay(newEnd),
        };
        queue.push(depId);
      }
    }
  }

  return next;
}

interface DragState {
  taskId: string;
  mode: "move" | "resize-start" | "resize-end";
  startClientX: number;
  initialStartDay: number;
  initialEndDay: number;
  pxPerDay: number;
  baseTasks: GanttTaskItem[];
}

interface NormalizedTaskSpan {
  task: GanttTaskItem;
  rowIndex: number;
  startDay: number;
  endDay: number;
  color: string;
}

interface TimelineTick {
  key: string;
  day: number;
  label: string;
  widthPx: number;
}

export function GanttNode({ node, onPatch, readOnly = false }: GanttNodeProps) {
  const { openSendViaArrow } = useTransfer();
  const [editingAssigneeId, setEditingAssigneeId] = useState<string | null>(null);
  const [depPickerId, setDepPickerId] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<{ taskId: string; startDay: number; endDay: number } | null>(null);

  const dragRef = useRef<DragState | null>(null);
  const onPatchRef = useRef(onPatch);
  const readOnlyRef = useRef(readOnly);

  useEffect(() => {
    onPatchRef.current = onPatch;
    readOnlyRef.current = readOnly;
  }, [onPatch, readOnly]);

  const tasks = node.tasks;
  const zoomScale = node.zoomScale;
  const showDeps = node.showDependencies !== false;
  const pxPerDay = SCALE_PX_PER_DAY[zoomScale] ?? SCALE_PX_PER_DAY.week;
  const today = todayEpochDay();

  const avgProgress = useMemo(() => {
    if (tasks.length === 0) return 0;
    const sum = tasks.reduce((acc, t) => acc + clampProgress(t.progress), 0);
    return Math.round(sum / tasks.length);
  }, [tasks]);

  const taskSpans = useMemo<NormalizedTaskSpan[]>(() => {
    return tasks.map((task, idx) => {
      const baseStart = parseIsoDay(task.startDate, today + idx * 2);
      const baseEnd = Math.max(baseStart, parseIsoDay(task.endDate, task.milestone ? baseStart : baseStart + 4));
      const preview = dragPreview && dragPreview.taskId === task.id ? dragPreview : null;
      const startDay = preview ? preview.startDay : baseStart;
      const endDay = preview ? preview.endDay : baseEnd;
      return {
        task,
        rowIndex: idx,
        startDay,
        endDay: task.milestone ? startDay : Math.max(startDay, endDay),
        color: task.color || TASK_COLORS[idx % TASK_COLORS.length]!,
      };
    });
  }, [tasks, today, dragPreview]);

  const { minDay, maxDay } = useMemo(() => {
    let min = today - 5;
    let max = today + 21;
    for (const span of taskSpans) {
      if (span.startDay - 4 < min) min = span.startDay - 4;
      if (span.endDay + 7 > max) max = span.endDay + 7;
    }
    return { minDay: min, maxDay: max };
  }, [taskSpans, today]);

  const totalDays = Math.max(14, maxDay - minDay + 1);
  const timelineWidth = totalDays * pxPerDay;
  const bodyHeight = Math.max(120, taskSpans.length * ROW_HEIGHT);
  const todayX = (today - minDay) * pxPerDay + pxPerDay * 0.5;

  const ticks = useMemo<TimelineTick[]>(() => {
    const out: TimelineTick[] = [];
    if (zoomScale === "day") {
      for (let d = minDay; d <= maxDay; d += 1) {
        const dt = new Date(d * MS_PER_DAY);
        out.push({
          key: `d-${d}`,
          day: d,
          label: `${dt.getUTCDate()}`,
          widthPx: pxPerDay,
        });
      }
      return out;
    }
    if (zoomScale === "week") {
      let d = minDay;
      while (d <= maxDay) {
        const dt = new Date(d * MS_PER_DAY);
        const dow = dt.getUTCDay();
        const daysLeftInWeek = dow === 0 ? 1 : 8 - dow;
        const span = Math.min(daysLeftInWeek, maxDay - d + 1);
        out.push({
          key: `w-${d}`,
          day: d,
          label: shortDateLabel(d),
          widthPx: span * pxPerDay,
        });
        d += span;
      }
      return out;
    }
    // Month ticks
    let d = minDay;
    while (d <= maxDay) {
      const dt = new Date(d * MS_PER_DAY);
      const nextMonthStart = Math.floor(
        Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) / MS_PER_DAY
      );
      const span = Math.max(1, Math.min(nextMonthStart - d, maxDay - d + 1));
      out.push({
        key: `m-${d}`,
        day: d,
        label: shortDateLabel(d, true),
        widthPx: span * pxPerDay,
      });
      d += span;
    }
    return out;
  }, [minDay, maxDay, zoomScale, pxPerDay]);

  const spanById = useMemo(() => {
    const map = new Map<string, NormalizedTaskSpan>();
    for (const span of taskSpans) {
      map.set(span.task.id, span);
    }
    return map;
  }, [taskSpans]);

  const dependencyPaths = useMemo(() => {
    if (!showDeps) return [];
    const paths: Array<{ key: string; d: string; color: string }> = [];
    for (const span of taskSpans) {
      const deps = span.task.dependsOn;
      if (!Array.isArray(deps) || deps.length === 0) continue;
      for (const depId of deps) {
        const up = spanById.get(depId);
        if (!up) continue;
        const x1 = up.task.milestone
          ? (up.startDay - minDay) * pxPerDay + pxPerDay * 0.5 + 10
          : (up.endDay - minDay + 1) * pxPerDay;
        const y1 = up.rowIndex * ROW_HEIGHT + ROW_HEIGHT / 2;
        const x2 = span.task.milestone
          ? (span.startDay - minDay) * pxPerDay + pxPerDay * 0.5 - 10
          : (span.startDay - minDay) * pxPerDay;
        const y2 = span.rowIndex * ROW_HEIGHT + ROW_HEIGHT / 2;
        const curveOffset = Math.max(20, Math.abs(x2 - x1) * 0.45);
        const d =
          x2 >= x1 - 4
            ? `M ${x1} ${y1} C ${x1 + curveOffset} ${y1}, ${x2 - curveOffset} ${y2}, ${x2} ${y2}`
            : `M ${x1} ${y1} C ${x1 + 26} ${y1}, ${x2 - 26} ${y2}, ${x2} ${y2}`;
        paths.push({
          key: `${depId}->${span.task.id}`,
          d,
          color: up.color,
        });
      }
    }
    return paths;
  }, [showDeps, taskSpans, spanById, minDay, pxPerDay]);

  const commitTaskDates = useCallback(
    (baseTasks: GanttTaskItem[], taskId: string, nextStart: number, nextEnd: number) => {
      if (readOnlyRef.current) return;
      const updated = baseTasks.map((t) => {
        if (t.id !== taskId) return t;
        const finalEnd = t.milestone ? nextStart : Math.max(nextStart, nextEnd);
        return {
          ...t,
          startDate: formatIsoDay(nextStart),
          endDate: formatIsoDay(finalEnd),
        };
      });
      const cascaded = cascadeDependentShifts(updated, taskId);
      onPatchRef.current({ tasks: cascaded });
    },
    []
  );

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const deltaDays = Math.round((e.clientX - drag.startClientX) / drag.pxPerDay);
      if (drag.mode === "move") {
        setDragPreview({
          taskId: drag.taskId,
          startDay: drag.initialStartDay + deltaDays,
          endDay: drag.initialEndDay + deltaDays,
        });
      } else if (drag.mode === "resize-start") {
        const nextStart = Math.min(drag.initialEndDay, drag.initialStartDay + deltaDays);
        setDragPreview({
          taskId: drag.taskId,
          startDay: nextStart,
          endDay: drag.initialEndDay,
        });
      } else {
        const nextEnd = Math.max(drag.initialStartDay, drag.initialEndDay + deltaDays);
        setDragPreview({
          taskId: drag.taskId,
          startDay: drag.initialStartDay,
          endDay: nextEnd,
        });
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      const deltaDays = Math.round((e.clientX - drag.startClientX) / drag.pxPerDay);
      setDragPreview(null);
      if (deltaDays === 0) return;

      let nextStart = drag.initialStartDay;
      let nextEnd = drag.initialEndDay;
      if (drag.mode === "move") {
        nextStart = drag.initialStartDay + deltaDays;
        nextEnd = drag.initialEndDay + deltaDays;
      } else if (drag.mode === "resize-start") {
        nextStart = Math.min(drag.initialEndDay, drag.initialStartDay + deltaDays);
      } else {
        nextEnd = Math.max(drag.initialStartDay, drag.initialEndDay + deltaDays);
      }
      commitTaskDates(drag.baseTasks, drag.taskId, nextStart, nextEnd);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [commitTaskDates]);

  const startBarDrag = (
    e: React.PointerEvent<HTMLButtonElement>,
    span: NormalizedTaskSpan,
    mode: DragState["mode"]
  ) => {
    if (readOnly) return;
    e.stopPropagation();
    e.preventDefault();
    dragRef.current = {
      taskId: span.task.id,
      mode,
      startClientX: e.clientX,
      initialStartDay: span.startDay,
      initialEndDay: span.endDay,
      pxPerDay,
      baseTasks: tasks,
    };
    setDragPreview({
      taskId: span.task.id,
      startDay: span.startDay,
      endDay: span.endDay,
    });
  };

  const nudgeTaskWithKeyboard = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    span: NormalizedTaskSpan
  ) => {
    if (readOnly) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const delta = e.key === "ArrowRight" ? 1 : -1;
    if (e.shiftKey && !span.task.milestone) {
      const nextEnd = Math.max(span.startDay, span.endDay + delta);
      commitTaskDates(tasks, span.task.id, span.startDay, nextEnd);
    } else {
      commitTaskDates(tasks, span.task.id, span.startDay + delta, span.endDay + delta);
    }
  };

  const updateTask = (taskId: string, patch: Partial<GanttTaskItem>) => {
    if (readOnly) return;
    onPatch({
      tasks: tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
    });
  };

  const toggleDependency = (taskId: string, upstreamId: string) => {
    if (readOnly || taskId === upstreamId) return;
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const current = Array.isArray(task.dependsOn) ? task.dependsOn : [];
    const exists = current.includes(upstreamId);
    const nextDeps = exists ? current.filter((d) => d !== upstreamId) : [...current, upstreamId];
    const updated = tasks.map((t) => (t.id === taskId ? { ...t, dependsOn: nextDeps } : t));
    onPatch({ tasks: exists ? updated : cascadeDependentShifts(updated, upstreamId) });
  };

  const addTask = () => {
    if (readOnly) return;
    const lastSpan = taskSpans[taskSpans.length - 1];
    const start = lastSpan ? lastSpan.endDay + 1 : today;
    const nextTask: GanttTaskItem = {
      id: `gt-${crypto.randomUUID().slice(0, 8)}`,
      title: `Phase ${tasks.length + 1}`,
      startDate: formatIsoDay(start),
      endDate: formatIsoDay(start + 4),
      progress: 0,
      color: TASK_COLORS[tasks.length % TASK_COLORS.length],
    };
    onPatch({ tasks: [...tasks, nextTask] });
  };

  const removeTask = (taskId: string) => {
    if (readOnly) return;
    const remaining = tasks
      .filter((t) => t.id !== taskId)
      .map((t) =>
        t.dependsOn?.includes(taskId)
          ? { ...t, dependsOn: t.dependsOn.filter((d) => d !== taskId) }
          : t
      );
    onPatch({ tasks: remaining });
  };

  const sendWholeTimeline = (e: React.MouseEvent<HTMLButtonElement>) => {
    openSendViaArrow(
      {
        nodeId: node.id,
        nodeType: "gantt",
        kind: "whole-card",
        label: node.title || "Gantt Timeline",
        rawValue: { title: node.title, tasks, avgProgress },
        numericValue: avgProgress,
        suggestedVarName: sanitizeVariableName(`${node.title || "gantt"}_progress`),
      },
      anchorFromEvent(e)
    );
  };

  const sendTask = (e: React.MouseEvent<HTMLButtonElement>, task: GanttTaskItem) => {
    openSendViaArrow(
      {
        nodeId: node.id,
        nodeType: "gantt",
        kind: "task",
        label: task.title || "Timeline Task",
        rawValue: task,
        numericValue: clampProgress(task.progress),
        itemId: task.id,
        suggestedVarName: sanitizeVariableName(`${task.title || "task"}_progress`),
      },
      anchorFromEvent(e)
    );
  };

  const markerId = `gantt-arrow-${node.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  return (
    <div className="flex flex-col h-full bg-[var(--vc-surface)] text-[var(--vc-text)] text-xs">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] shrink-0">
        <div className="flex items-center gap-1.5">
          <CalendarDays className="w-3.5 h-3.5 text-[var(--vc-accent)] shrink-0" />
          <div
            role="group"
            aria-label="Timeline zoom scale"
            className="inline-flex rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface)] p-0.5"
          >
            {(["day", "week", "month"] as const).map((scale) => (
              <button
                key={scale}
                type="button"
                disabled={readOnly}
                aria-pressed={zoomScale === scale}
                onClick={() => onPatch({ zoomScale: scale })}
                className={`px-2 py-0.5 rounded-md text-[10px] font-medium capitalize transition-colors ${
                  zoomScale === scale
                    ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                    : "text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)]"
                } disabled:opacity-60`}
              >
                {scale}
              </button>
            ))}
          </div>
          <span className="ml-1 font-mono text-[10px] text-[var(--vc-success)] font-semibold">
            {avgProgress}% avg
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={readOnly}
            aria-pressed={showDeps}
            title="Toggle dependency connectors"
            onClick={() => onPatch({ showDependencies: !showDeps })}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-medium transition-colors ${
              showDeps
                ? "border-[var(--vc-accent)] bg-sky-500/15 text-[var(--vc-accent)]"
                : "border-[var(--vc-border)] bg-[var(--vc-surface)] text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
            } disabled:opacity-60`}
          >
            <GitBranch className="w-3 h-3" aria-hidden="true" />
            Deps
          </button>

          {!readOnly && (
            <button
              type="button"
              onClick={addTask}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface)] hover:bg-[var(--vc-surface-hover)] text-[10px] font-medium text-[var(--vc-text)]"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              Task
            </button>
          )}

          {!readOnly && (
            <button
              type="button"
              onClick={sendWholeTimeline}
              title="Send timeline & average progress via connected arrow"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--vc-accent)] bg-sky-500/15 hover:bg-sky-500/25 text-[10px] font-medium text-[var(--vc-accent)]"
            >
              <Send className="w-3 h-3" aria-hidden="true" />
              Send
            </button>
          )}
        </div>
      </div>

      {/* Main Split Grid: Task List (Left) + Synchronized Scrollable Timeline (Right) */}
      <div
        data-wheel-trap="true"
        className="flex-1 min-h-0 overflow-auto overscroll-contain"
      >
        {tasks.length === 0 ? (
          <div className="h-full min-h-[140px] flex flex-col items-center justify-center gap-2 text-[var(--vc-text-muted)] px-4">
            <p className="italic text-xs">No timeline tasks yet.</p>
            {!readOnly && (
              <button
                type="button"
                onClick={addTask}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add first task
              </button>
            )}
          </div>
        ) : (
          <div
            className="grid min-w-max"
            style={{ gridTemplateColumns: `252px ${timelineWidth}px` }}
          >
            {/* Sticky Left Task Column */}
            <div className="sticky left-0 z-20 bg-[var(--vc-surface)] border-r border-[var(--vc-border)]">
              <div
                className="sticky top-0 z-30 flex items-center justify-between px-2.5 border-b border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[10px] font-semibold uppercase tracking-wide text-[var(--vc-text-muted)]"
                style={{ height: HEADER_HEIGHT }}
              >
                <span>Task ({tasks.length})</span>
                <span>Progress / Actions</span>
              </div>

              {taskSpans.map(({ task, color }) => {
                const pct = clampProgress(task.progress);
                const isEditingAssignee = editingAssigneeId === task.id;
                const isDepOpen = depPickerId === task.id;
                return (
                  <div
                    key={task.id}
                    className="group/row relative flex flex-col justify-center gap-1 px-2.5 border-b border-[var(--vc-border)] hover:bg-[var(--vc-surface-hover)] transition-colors"
                    style={{ height: ROW_HEIGHT }}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: color }}
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={task.title}
                        readOnly={readOnly}
                        aria-label={`Task title: ${task.title || "Untitled"}`}
                        onChange={(e) => updateTask(task.id, { title: e.target.value })}
                        className="flex-1 min-w-0 bg-transparent text-[11px] font-medium text-[var(--vc-text)] outline-none truncate"
                      />
                      {task.linkedRef && (
                        <span
                          role="img"
                          aria-label="Linked via arrow"
                          title={`Linked (${task.linkedRef.mode})${task.linkedRef.variableName ? ` • {{${task.linkedRef.variableName}}}` : ""}`}
                          className="text-[var(--vc-accent)] shrink-0"
                        >
                          <Link2 className="w-3 h-3" aria-hidden="true" />
                        </span>
                      )}
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={(e) => sendTask(e, task)}
                          title="Send task via arrow"
                          aria-label={`Send ${task.title || "task"} via arrow`}
                          className="p-0.5 rounded text-[var(--vc-text-muted)] hover:text-[var(--vc-accent)] hover:bg-sky-500/15 opacity-75 group-hover/row:opacity-100 shrink-0"
                        >
                          <Send className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() => removeTask(task.id)}
                          title="Delete task"
                          aria-label={`Delete ${task.title || "task"}`}
                          className="p-0.5 rounded text-[var(--vc-text-muted)] hover:text-[var(--vc-danger)] opacity-0 group-hover/row:opacity-100 focus:opacity-100 shrink-0"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 min-w-0">
                      {isEditingAssignee && !readOnly ? (
                        <input
                          type="text"
                          autoFocus
                          value={task.assignee ?? ""}
                          placeholder="Assignee"
                          aria-label="Task assignee"
                          onChange={(e) => updateTask(task.id, { assignee: e.target.value })}
                          onBlur={() => setEditingAssigneeId(null)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === "Escape") {
                              setEditingAssigneeId(null);
                            }
                          }}
                          className="w-20 px-1 py-0 rounded bg-[var(--vc-surface-elevated)] border border-[var(--vc-accent)] text-[10px] text-[var(--vc-text)] outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() => setEditingAssigneeId(task.id)}
                          title="Edit assignee"
                          className="inline-flex items-center gap-0.5 max-w-[68px] px-1.5 py-0 rounded-full border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[9px] text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] truncate disabled:opacity-70"
                        >
                          <User className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{task.assignee?.trim() || "Assign"}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={readOnly}
                        aria-pressed={Boolean(task.milestone)}
                        title={task.milestone ? "Convert to bar task" : "Convert to milestone"}
                        aria-label={`Toggle milestone for ${task.title || "task"}`}
                        onClick={() =>
                          updateTask(task.id, {
                            milestone: !task.milestone,
                            endDate: !task.milestone ? task.startDate : task.endDate,
                          })
                        }
                        className={`p-0.5 rounded border text-[9px] shrink-0 ${
                          task.milestone
                            ? "border-amber-500/50 bg-amber-500/15 text-[var(--vc-warning)]"
                            : "border-transparent text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
                        } disabled:opacity-60`}
                      >
                        <Diamond className="w-2.5 h-2.5" aria-hidden="true" />
                      </button>

                      {!readOnly && tasks.length > 1 && (
                        <button
                          type="button"
                          aria-expanded={isDepOpen}
                          title="Set task dependencies"
                          aria-label={`Dependencies for ${task.title || "task"}`}
                          onClick={() => setDepPickerId(isDepOpen ? null : task.id)}
                          className={`p-0.5 rounded text-[9px] shrink-0 ${
                            (task.dependsOn?.length ?? 0) > 0
                              ? "text-[var(--vc-accent)]"
                              : "text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
                          }`}
                        >
                          <GitBranch className="w-2.5 h-2.5" aria-hidden="true" />
                        </button>
                      )}

                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        disabled={readOnly}
                        value={pct}
                        aria-label={`Progress for ${task.title || "task"}`}
                        onChange={(e) =>
                          updateTask(task.id, { progress: clampProgress(Number(e.target.value)) })
                        }
                        className="flex-1 min-w-[44px] h-1 accent-[var(--vc-accent)] cursor-pointer disabled:cursor-default"
                      />
                      <span className="w-7 text-right font-mono text-[9px] text-[var(--vc-text-muted)] shrink-0">
                        {pct}%
                      </span>
                    </div>

                    {isDepOpen && !readOnly && (
                      <div className="absolute left-2 top-full mt-0.5 z-40 w-52 rounded-lg border border-[var(--vc-border-strong)] bg-[var(--vc-surface-popover)] p-2 shadow-lg">
                        <div className="text-[10px] font-semibold text-[var(--vc-text-muted)] mb-1">
                          Depends on:
                        </div>
                        <div className="max-h-32 overflow-y-auto overscroll-contain space-y-1">
                          {tasks
                            .filter((candidate) => candidate.id !== task.id)
                            .map((candidate) => {
                              const checked = Boolean(task.dependsOn?.includes(candidate.id));
                              return (
                                <label
                                  key={candidate.id}
                                  className="flex items-center gap-1.5 text-[10px] text-[var(--vc-text)] cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleDependency(task.id, candidate.id)}
                                    className="accent-[var(--vc-accent)]"
                                  />
                                  <span className="truncate">{candidate.title || "Untitled"}</span>
                                </label>
                              );
                            })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Right Synchronized Timeline */}
            <div className="relative" style={{ width: timelineWidth }}>
              {/* Tick Header */}
              <div
                className="sticky top-0 z-10 flex border-b border-[var(--vc-border)] bg-[var(--vc-surface-elevated)]"
                style={{ height: HEADER_HEIGHT }}
              >
                {ticks.map((tick) => (
                  <div
                    key={tick.key}
                    className="flex items-center justify-center border-r border-[var(--vc-border)] text-[10px] font-medium text-[var(--vc-text-muted)] shrink-0 select-none overflow-hidden whitespace-nowrap"
                    style={{ width: tick.widthPx }}
                  >
                    {tick.label}
                  </div>
                ))}
              </div>

              {/* Timeline Body */}
              <div className="relative" style={{ height: bodyHeight }}>
                {/* Background Grid Lines */}
                <div className="pointer-events-none absolute inset-0 flex">
                  {ticks.map((tick) => (
                    <div
                      key={`grid-${tick.key}`}
                      className="h-full border-r border-[var(--vc-border)] opacity-35 shrink-0"
                      style={{ width: tick.widthPx }}
                    />
                  ))}
                </div>

                {/* Horizontal Row Dividers */}
                {taskSpans.map((span) => (
                  <div
                    key={`row-${span.task.id}`}
                    className="pointer-events-none absolute left-0 right-0 border-b border-[var(--vc-border)] opacity-60"
                    style={{ top: span.rowIndex * ROW_HEIGHT, height: ROW_HEIGHT }}
                  />
                ))}

                {/* Today Vertical Line */}
                <div
                  className="pointer-events-none absolute top-0 bottom-0 z-10 w-px bg-[var(--vc-danger)]"
                  style={{ left: todayX }}
                  aria-hidden="true"
                >
                  <span className="absolute top-0.5 left-1.5 px-1 py-0 rounded border border-rose-500/60 bg-rose-500/20 text-[8px] font-bold uppercase text-[var(--vc-danger)] leading-tight whitespace-nowrap">
                    Today
                  </span>
                </div>

                {/* Curved SVG Dependency Connectors */}
                {dependencyPaths.length > 0 && (
                  <svg
                    className="pointer-events-none absolute inset-0 z-10"
                    width={timelineWidth}
                    height={bodyHeight}
                    aria-hidden="true"
                  >
                    <defs>
                      <marker
                        id={markerId}
                        viewBox="0 0 8 8"
                        refX="7"
                        refY="4"
                        markerWidth="6"
                        markerHeight="6"
                        orient="auto-start-reverse"
                      >
                        <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--vc-accent)" />
                      </marker>
                    </defs>
                    {dependencyPaths.map((edge) => (
                      <path
                        key={edge.key}
                        d={edge.d}
                        fill="none"
                        stroke={edge.color}
                        strokeOpacity={0.78}
                        strokeWidth={1.6}
                        markerEnd={`url(#${markerId})`}
                      />
                    ))}
                  </svg>
                )}

                {/* Draggable Task Bars & Milestone Diamonds */}
                {taskSpans.map((span) => {
                  const top = span.rowIndex * ROW_HEIGHT + (ROW_HEIGHT - BAR_HEIGHT) / 2;
                  const pct = clampProgress(span.task.progress);

                  if (span.task.milestone) {
                    const centerX = (span.startDay - minDay) * pxPerDay + pxPerDay * 0.5;
                    return (
                      <button
                        key={`bar-${span.task.id}`}
                        type="button"
                        disabled={readOnly}
                        aria-label={`Milestone ${span.task.title} on ${formatIsoDay(span.startDay)}. Use arrow keys to shift.`}
                        title={`${span.task.title} • ${formatIsoDay(span.startDay)} (Milestone)`}
                        onPointerDown={(e) => startBarDrag(e, span, "move")}
                        onKeyDown={(e) => nudgeTaskWithKeyboard(e, span)}
                        style={{
                          left: centerX - 10,
                          top: span.rowIndex * ROW_HEIGHT + ROW_HEIGHT / 2 - 10,
                          backgroundColor: span.color,
                        }}
                        className={`absolute z-20 w-5 h-5 rotate-45 rounded-[3px] border-2 border-[var(--vc-surface)] shadow-md transition-transform ${
                          readOnly ? "cursor-default" : "cursor-grab active:cursor-grabbing hover:scale-110"
                        }`}
                      />
                    );
                  }

                  const left = (span.startDay - minDay) * pxPerDay;
                  const width = Math.max(pxPerDay, (span.endDay - span.startDay + 1) * pxPerDay);

                  return (
                    <div
                      key={`bar-${span.task.id}`}
                      style={{ left, top, width, height: BAR_HEIGHT }}
                      className="group/bar absolute z-20 flex items-center"
                    >
                      <button
                        type="button"
                        disabled={readOnly}
                        aria-label={`${span.task.title}: ${formatIsoDay(span.startDay)} to ${formatIsoDay(span.endDay)}, ${pct}% complete. Use arrow keys to shift or Shift+arrow to resize.`}
                        title={`${span.task.title} • ${formatIsoDay(span.startDay)} → ${formatIsoDay(span.endDay)} (${pct}%)`}
                        onPointerDown={(e) => startBarDrag(e, span, "move")}
                        onKeyDown={(e) => nudgeTaskWithKeyboard(e, span)}
                        style={{ borderColor: span.color, backgroundColor: `${span.color}2b` }}
                        className={`relative w-full h-full rounded-md border overflow-hidden text-left shadow-sm ${
                          readOnly ? "cursor-default" : "cursor-grab active:cursor-grabbing"
                        }`}
                      >
                        <span
                          className="absolute inset-y-0 left-0 transition-[width] duration-100"
                          style={{ width: `${pct}%`, backgroundColor: span.color, opacity: 0.72 }}
                          aria-hidden="true"
                        />
                        <span className="relative z-10 px-2 text-[10px] font-semibold text-[var(--vc-text)] truncate block leading-[22px] drop-shadow-sm">
                          {span.task.title}
                        </span>
                      </button>

                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            aria-label={`Resize start date of ${span.task.title}`}
                            title="Drag to resize start date"
                            onPointerDown={(e) => startBarDrag(e, span, "resize-start")}
                            className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize rounded-l-md bg-transparent hover:bg-white/30 focus:bg-sky-400/60"
                          />
                          <button
                            type="button"
                            aria-label={`Resize end date of ${span.task.title}`}
                            title="Drag to resize end date"
                            onPointerDown={(e) => startBarDrag(e, span, "resize-end")}
                            className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize rounded-r-md bg-transparent hover:bg-white/30 focus:bg-sky-400/60"
                          />
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
