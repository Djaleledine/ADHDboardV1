"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CanvasNode, TaskPriority } from "@velocanvas/sync";
import {
  Check,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  FocusSoundscapeEngine,
  type SoundscapeMode,
} from "../../lib/audio/focus-soundscapes";

export interface FocusTaskRow {
  id: string;
  nodeId: string;
  columnId?: string;
  source: "checklist" | "kanban" | "local";
  text: string;
  done: boolean;
  priority: TaskPriority;
}

export interface MobileFocusTasksProps {
  nodes?: CanvasNode[];
  onToggleChecklistItem?: (nodeId: string, itemId: string) => void;
  onToggleKanbanCard?: (nodeId: string, columnId: string, cardId: string) => void;
  onQuickAddTask?: (text: string, priority: TaskPriority) => void;
}

const TIMER_PRESETS: readonly { label: string; seconds: number }[] = [
  { label: "25m", seconds: 25 * 60 },
  { label: "15m", seconds: 15 * 60 },
  { label: "5m", seconds: 5 * 60 },
];

const SOUNDSCAPE_MODES: readonly { id: SoundscapeMode; label: string }[] = [
  { id: "off", label: "Off" },
  { id: "brown", label: "Brown" },
  { id: "pink", label: "Pink" },
  { id: "rain", label: "Rain" },
];

function extractBoardTasks(nodes: CanvasNode[]): FocusTaskRow[] {
  const rows: FocusTaskRow[] = [];
  for (const node of nodes) {
    if (node.type === "checklist") {
      for (const item of node.items) {
        rows.push({
          id: item.id,
          nodeId: node.id,
          source: "checklist",
          text: item.text,
          done: item.done,
          priority: item.priority ?? "medium",
        });
      }
    } else if (node.type === "kanban") {
      for (const col of node.columns) {
        for (const card of col.cards) {
          rows.push({
            id: card.id,
            nodeId: node.id,
            columnId: col.id,
            source: "kanban",
            text: card.title,
            done: Boolean(card.done),
            priority: card.priority ?? "medium",
          });
        }
      }
    }
  }
  return rows;
}

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Cross-board Focus & Task Studio:
 * - Checklist / Kanban swipe-friendly task triage
 * - Visual Pomodoro Time-Blindness SVG progress ring
 * - Zero-asset Web Audio API FocusSoundscapeEngine (brown / pink / rain / off)
 */
export function MobileFocusTasks({
  nodes = [],
  onToggleChecklistItem,
  onToggleKanbanCard,
  onQuickAddTask,
}: MobileFocusTasksProps) {
  const [localTasks, setLocalTasks] = useState<FocusTaskRow[]>([]);
  const [draftText, setDraftText] = useState("");
  const [draftPriority, setDraftPriority] = useState<TaskPriority>("medium");

  const [presetSec, setPresetSec] = useState(25 * 60);
  const [remainingSec, setRemainingSec] = useState(25 * 60);
  const [running, setRunning] = useState(false);

  const [soundMode, setSoundMode] = useState<SoundscapeMode>("off");
  const [volume, setVolume] = useState(0.4);
  const audioRef = useRef<FocusSoundscapeEngine | null>(null);

  useEffect(() => {
    audioRef.current = new FocusSoundscapeEngine();
    return () => {
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          setRunning(false);
          if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
            navigator.vibrate([120, 80, 120]);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const tasks = useMemo(() => {
    const boardTasks = extractBoardTasks(nodes);
    return [...localTasks, ...boardTasks];
  }, [localTasks, nodes]);

  const handleToggle = useCallback(
    (task: FocusTaskRow) => {
      if (task.source === "checklist" && onToggleChecklistItem) {
        onToggleChecklistItem(task.nodeId, task.id);
      } else if (task.source === "kanban" && task.columnId && onToggleKanbanCard) {
        onToggleKanbanCard(task.nodeId, task.columnId, task.id);
      } else {
        setLocalTasks((prev) =>
          prev.map((row) => (row.id === task.id ? { ...row, done: !row.done } : row)),
        );
      }
    },
    [onToggleChecklistItem, onToggleKanbanCard],
  );

  const handleAddTask = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      const text = draftText.trim();
      if (!text) return;
      if (onQuickAddTask) {
        onQuickAddTask(text, draftPriority);
      } else {
        setLocalTasks((prev) => [
          {
            id: `local-${Date.now()}`,
            nodeId: "local",
            source: "local",
            text,
            done: false,
            priority: draftPriority,
          },
          ...prev,
        ]);
      }
      setDraftText("");
    },
    [draftPriority, draftText, onQuickAddTask],
  );

  const handleSelectSound = useCallback((next: SoundscapeMode) => {
    setSoundMode(next);
    audioRef.current?.setMode(next);
  }, []);

  const handleVolumeChange = useCallback((next: number) => {
    setVolume(next);
    audioRef.current?.setVolume(next);
  }, []);

  const progress = presetSec > 0 ? Math.min(1, Math.max(0, remainingSec / presetSec)) : 0;
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  return (
    <div className="flex flex-col h-full w-full overflow-y-auto p-3 space-y-4 bg-[var(--vc-bg)] text-[var(--vc-text)]">
      {/* Visual Time-Blindness Pomodoro Ring */}
      <section className="rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-4 flex flex-col items-center gap-3">
        <div className="relative flex items-center justify-center w-36 h-36">
          <svg className="w-36 h-36 -rotate-90" viewBox="0 0 140 140" aria-hidden="true">
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="var(--vc-surface-elevated)"
              strokeWidth="10"
            />
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="var(--vc-accent)"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-2xl font-bold" aria-live="off">
              {formatClock(remainingSec)}
            </span>
            <span className="text-[11px] text-[var(--vc-text-muted)]">
              {running ? "Focus active" : "Ready"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {TIMER_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setRunning(false);
                setPresetSec(preset.seconds);
                setRemainingSec(preset.seconds);
              }}
              className={`min-h-[44px] min-w-[52px] rounded-full border text-xs font-semibold ${
                presetSec === preset.seconds
                  ? "border-[var(--vc-accent)] bg-[var(--vc-surface-elevated)] text-[var(--vc-accent)]"
                  : "border-[var(--vc-border)] text-[var(--vc-text-muted)]"
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full">
          <button
            type="button"
            onClick={() => setRunning((prev) => !prev)}
            className="flex-1 min-h-[48px] rounded-[var(--vc-radius-lg)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] font-semibold text-sm inline-flex items-center justify-center gap-2"
          >
            {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span>{running ? "Pause" : "Start Focus"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setRunning(false);
              setRemainingSec(presetSec);
            }}
            aria-label="Reset focus timer"
            className="min-w-[48px] min-h-[48px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] inline-flex items-center justify-center"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Offline Procedural Focus Soundscapes */}
      <section className="rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-3.5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--vc-text-muted)]">
            {soundMode === "off" ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5 text-[var(--vc-accent)]" />}
            <span>Focus Soundscape</span>
          </div>
          <span className="font-mono text-[11px] text-[var(--vc-text-muted)]">
            {Math.round(volume * 100)}%
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {SOUNDSCAPE_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => handleSelectSound(m.id)}
              className={`min-h-[44px] rounded-[var(--vc-radius-md)] border text-xs font-semibold ${
                soundMode === m.id
                  ? "border-[var(--vc-accent)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                  : "border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text-muted)]"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          onChange={(e) => handleVolumeChange(Number(e.target.value))}
          aria-label="Soundscape volume"
          className="w-full accent-sky-400"
        />
      </section>

      {/* Quick Task Triage */}
      <section className="space-y-2.5">
        <form onSubmit={handleAddTask} className="flex items-center gap-2">
          <input
            type="text"
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            placeholder="Quick task…"
            aria-label="New task"
            className="flex-1 min-w-0 min-h-[44px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-3 text-sm"
          />
          <select
            value={draftPriority}
            onChange={(e) => setDraftPriority(e.target.value as TaskPriority)}
            aria-label="Priority"
            className="min-h-[44px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-2 text-xs"
          >
            <option value="low">Low</option>
            <option value="medium">Med</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
          <button
            type="submit"
            aria-label="Add task"
            className="min-w-[44px] min-h-[44px] rounded-[var(--vc-radius-md)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] inline-flex items-center justify-center shrink-0"
          >
            <Plus className="w-5 h-5" />
          </button>
        </form>

        <div className="space-y-2">
          {tasks.length === 0 ? (
            <div className="rounded-[var(--vc-radius-lg)] border border-dashed border-[var(--vc-border)] p-5 text-center text-xs text-[var(--vc-text-muted)]">
              Add a focus task above or open a board with checklists/Kanban cards.
            </div>
          ) : (
            tasks.map((task) => (
              <button
                key={`${task.source}-${task.nodeId}-${task.id}`}
                type="button"
                onClick={() => handleToggle(task)}
                className="w-full min-h-[52px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-3 py-2 flex items-center gap-3 text-left"
              >
                <span
                  className={`w-6 h-6 rounded-full border-2 inline-flex items-center justify-center shrink-0 ${
                    task.done
                      ? "border-[var(--vc-success)] bg-[var(--vc-success)] text-slate-950"
                      : "border-[var(--vc-border-strong)]"
                  }`}
                >
                  {task.done && <Check className="w-3.5 h-3.5" />}
                </span>
                <span
                  className={`flex-1 min-w-0 text-sm truncate ${
                    task.done ? "line-through text-[var(--vc-text-muted)]" : ""
                  }`}
                >
                  {task.text}
                </span>
                <span className="rounded-full bg-[var(--vc-surface-elevated)] px-2 py-0.5 text-[10px] uppercase text-[var(--vc-text-muted)] shrink-0">
                  {task.priority}
                </span>
              </button>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
