"use client";

import React, { useMemo, useRef, useState } from "react";
import type {
  CanvasNode,
  ChecklistNodeData,
  ConnectionStatus,
  KanbanNodeData,
  MiniAppKind,
  MiniAppNodeData,
  PeerAwarenessState,
  TaskPriority,
} from "@velocanvas/sync";
import {
  AppWindow,
  ArrowLeftRight,
  Blocks,
  Brain,
  Briefcase,
  Calculator,
  Calendar,
  Check,
  CheckSquare,
  Cpu,
  ExternalLink,
  FileText,
  ListChecks,
  Mic,
  MicOff,
  Monitor,
  PenTool,
  Plus,
  Share2,
  Sparkles,
  StickyNote,
  Target,
  Timer,
  Trash2,
  Users,
  Video,
  Wifi,
  WifiOff,
  Zap,
} from "lucide-react";
import { MiniAppNode, type ExpressionEvaluator } from "../nodes/MiniAppNode";
import { BOARD_TEMPLATES, type TemplateId } from "../canvas/templates";
import { useModeStore, type WorkspaceMode } from "../stores/useModeStore";
import type {
  InkPoint,
  RecognizedShape,
  SwipeGesture,
} from "../workers/spatial-client";

export interface MobileWorkspaceProps {
  roomId: string;
  localUser: { id: string; name: string; color: string };
  status: ConnectionStatus;
  peers: PeerAwarenessState[];
  nodes: CanvasNode[];
  backend?: "rust-wasm";
  readOnly?: boolean;
  evaluateExpression?: ExpressionEvaluator;
  onRecognizeShape?: (points: InkPoint[]) => Promise<RecognizedShape | null>;
  onClassifySwipe?: (dx: number, dy: number, dtMs: number) => Promise<SwipeGesture | null>;
  onOpenShare?: () => void;
  onPatchNode: (id: string, patch: Partial<CanvasNode>) => void;
  onQuickAddTask: (text: string, priority: TaskPriority) => void;
  onQuickCaptureNote: (title: string, text: string) => void;
  onSpawnMiniApp: (kind: MiniAppKind) => void;
  onInspectChecklistTask: (nodeId: string, itemId: string) => void;
  onInspectKanbanCard: (nodeId: string, colId: string, cardId: string) => void;
  onUpdateUserName: (name: string) => void;
  onOpenNewWindow: () => void;
  onOpenTemplateInNewWindow: (id: TemplateId) => void;
  onSwitchToDesktop: () => void;
}

type MobileTab = "tasks" | "apps" | "sketch" | "capture" | "rooms";

export function MobileWorkspace({
  roomId,
  localUser,
  status,
  peers,
  nodes,
  backend = "rust-wasm",
  readOnly = false,
  evaluateExpression,
  onRecognizeShape,
  onClassifySwipe,
  onOpenShare,
  onPatchNode,
  onQuickAddTask,
  onQuickCaptureNote,
  onSpawnMiniApp,
  onInspectChecklistTask,
  onInspectKanbanCard,
  onUpdateUserName,
  onOpenNewWindow,
  onOpenTemplateInNewWindow,
  onSwitchToDesktop,
}: MobileWorkspaceProps) {
  const mode = useModeStore((s) => s.mode);
  const lowPower = useModeStore((s) => s.lowPower);
  const setMode = useModeStore((s) => s.setMode);
  const setLowPower = useModeStore((s) => s.setLowPower);

  const [tab, setTab] = useState<MobileTab>("tasks");
  const [taskFilter, setTaskFilter] = useState<"open" | "all" | "done">("open");
  const [newTaskText, setNewTaskText] = useState("");
  const [newTaskPrio, setNewTaskPrio] = useState<TaskPriority>("med");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [capturedToast, setCapturedToast] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState(localUser.name);

  const swipeStartRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const sketchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sketchPtsRef = useRef<InkPoint[]>([]);
  const isDrawingRef = useRef(false);
  const [recognized, setRecognized] = useState<RecognizedShape | null>(null);
  const [sketchCount, setSketchCount] = useState(0);
  const [listeningTarget, setListeningTarget] = useState<"task" | "note" | null>(null);

  const showToast = (msg: string) => {
    setCapturedToast(msg);
    window.setTimeout(() => setCapturedToast(null), 2200);
  };

  const startVoiceDictation = (target: "task" | "note") => {
    if (readOnly) return;
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast("Voice dictation not supported in this browser");
      return;
    }
    try {
      const rec = new SpeechRec() as {
        lang: string;
        interimResults: boolean;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
      rec.lang = "en-US";
      rec.interimResults = false;
      setListeningTarget(target);
      rec.onresult = (e) => {
        const transcript = e.results[0]?.[0]?.transcript?.trim() ?? "";
        if (transcript) {
          if (target === "task") setNewTaskText((prev) => (prev ? `${prev} ${transcript}` : transcript));
          else setNoteBody((prev) => (prev ? `${prev} ${transcript}` : transcript));
          showToast("Voice captured!");
        }
      };
      rec.onerror = () => {
        setListeningTarget(null);
        showToast("Voice capture cancelled");
      };
      rec.onend = () => setListeningTarget(null);
      rec.start();
    } catch {
      setListeningTarget(null);
    }
  };

  const tasks = useMemo(() => {
    const out: {
      key: string;
      text: string;
      done: boolean;
      priority?: TaskPriority;
      dueDate?: string;
      sourceTitle: string;
      subtaskCount?: string;
      hasNotes?: boolean;
      toggle: () => void;
      inspect: () => void;
    }[] = [];

    for (const node of nodes) {
      if (node.type === "checklist") {
        const cl = node as ChecklistNodeData;
        for (const item of cl.items) {
          const st = item.subtasks?.length ?? 0;
          const sd = item.subtasks?.filter((s) => s.done).length ?? 0;
          out.push({
            key: `mcl:${cl.id}:${item.id}`,
            text: item.text,
            done: item.done,
            priority: item.priority,
            dueDate: item.dueDate,
            sourceTitle: cl.title,
            subtaskCount: st > 0 ? `${sd}/${st}` : undefined,
            hasNotes: Boolean(item.notes?.trim()),
            toggle: () => {
              if (readOnly) return;
              onPatchNode(cl.id, {
                items: cl.items.map((i) => (i.id === item.id ? { ...i, done: !i.done } : i)),
              });
            },
            inspect: () => onInspectChecklistTask(cl.id, item.id),
          });
        }
      } else if (node.type === "kanban") {
        const kb = node as KanbanNodeData;
        for (const col of kb.columns) {
          for (const card of col.cards) {
            const done = card.done ?? /done|shipped|complete/i.test(col.title);
            const st = card.subtasks?.length ?? 0;
            const sd = card.subtasks?.filter((s) => s.done).length ?? 0;
            out.push({
              key: `mkb:${kb.id}:${col.id}:${card.id}`,
              text: card.title,
              done,
              priority: card.priority,
              dueDate: card.dueDate,
              sourceTitle: `${kb.title} · ${col.title}`,
              subtaskCount: st > 0 ? `${sd}/${st}` : undefined,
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

  const miniApps = useMemo(
    () => nodes.filter((n): n is MiniAppNodeData => n.type === "miniapp"),
    [nodes]
  );

  const completedTasks = tasks.filter((t) => t.done).length;
  const openTasks = tasks.length - completedTasks;
  const highPriorityOpen = tasks.filter((t) => !t.done && t.priority === "high").length;
  const progressPct = tasks.length === 0 ? 0 : Math.round((completedTasks / tasks.length) * 100);

  const visibleTasks = tasks.filter((t) => {
    if (taskFilter === "open") return !t.done;
    if (taskFilter === "done") return t.done;
    return true;
  });

  const handleAddTask = () => {
    if (readOnly) return;
    const trimmed = newTaskText.trim();
    if (!trimmed) return;
    onQuickAddTask(trimmed, newTaskPrio);
    setNewTaskText("");
    showToast("Task synced to board");
  };

  const handleCaptureNote = () => {
    if (readOnly) return;
    if (!noteTitle.trim() && !noteBody.trim()) return;
    onQuickCaptureNote(noteTitle.trim() || "Mobile Note", noteBody.trim());
    setNoteTitle("");
    setNoteBody("");
    showToast("Sticky card added to canvas");
  };

  const handleNativeShare = async () => {
    if (onOpenShare) {
      onOpenShare();
      return;
    }
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `VeloCanvas — ${roomId}`,
          text: "Join my live VeloCanvas workspace:",
          url,
        });
        return;
      } catch {
        // User cancelled or unsupported; fall back to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast("Room link copied!");
    } catch {
      window.prompt("Copy room link:", url);
    }
  };

  const getSketchPoint = (e: React.PointerEvent<HTMLCanvasElement>): InkPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      pressure: e.pressure || 0.5,
    };
  };

  const handleSketchDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (readOnly) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getSketchPoint(e);
    sketchPtsRef.current = [pt];
    const ctx = sketchCanvasRef.current?.getContext("2d");
    if (ctx) {
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
    }
  };

  const handleSketchMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const pt = getSketchPoint(e);
    sketchPtsRef.current.push(pt);
    const ctx = sketchCanvasRef.current?.getContext("2d");
    if (ctx) {
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    }
  };

  const handleSketchUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const pts = sketchPtsRef.current;
    if (pts.length >= 3) {
      setSketchCount((c) => c + 1);
      if (onRecognizeShape) {
        void onRecognizeShape(pts)
          .then((shape) => {
            if (shape) setRecognized(shape);
          })
          .catch(() => {
            // Keep silent if WASM worker is busy
          });
      }
      if (typeof navigator !== "undefined" && navigator.vibrate) {
        navigator.vibrate(10);
      }
    }
  };

  const clearSketch = () => {
    const canvas = sketchCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    sketchPtsRef.current = [];
    setRecognized(null);
    setSketchCount(0);
  };

  const convertSketchToCard = () => {
    if (readOnly) return;
    const label = recognized
      ? `${recognized.kind.toUpperCase()} (${Math.round(recognized.confidence * 100)}%)`
      : "Mobile Sketch";
    onQuickCaptureNote(
      `Sketch: ${label}`,
      `Captured on VeloCanvas Mobile (${sketchCount} stroke${sketchCount === 1 ? "" : "s"}, WASM Shape Engine).`
    );
    clearSketch();
    showToast("Converted sketch to board card!");
  };

  const handleTaskSwipeEnd = (
    task: (typeof visibleTasks)[number],
    dx: number,
    dy: number,
    dtMs: number
  ) => {
    if (readOnly) return;
    if (onClassifySwipe) {
      void onClassifySwipe(dx, dy, dtMs).then((sw) => {
        if (sw?.direction === "right") {
          task.toggle();
          showToast(task.done ? "Marked open" : "Completed!");
        }
      });
      return;
    }
    if (dx > 72 && Math.abs(dx) > Math.abs(dy) * 1.5 && dtMs < 700) {
      task.toggle();
      if (typeof navigator !== "undefined" && navigator.vibrate) {
        navigator.vibrate(12);
      }
      showToast(task.done ? "Marked open" : "Completed!");
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[#0b0f19] text-slate-100 select-none">
      {/* Compact Mobile Header */}
      <header
        role="banner"
        aria-label="VeloCanvas Mobile Header"
        className="flex flex-col gap-2 px-4 py-3 border-b border-slate-800/90 bg-slate-900/95 backdrop-blur-md"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-base font-bold tracking-tight text-white">
              Velo<span className="text-sky-400">Canvas</span>
            </span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 inline-flex items-center gap-1">
              <Cpu className="w-2.5 h-2.5" aria-hidden="true" />
              {backend === "rust-wasm" ? "WASM" : backend}
            </span>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-800 text-slate-400 truncate max-w-[90px]">
              {roomId}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              aria-label={`Sync status: ${status}`}
              className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded-full ${
                status === "connected"
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-slate-800 text-slate-400"
              }`}
            >
              {status === "connected" ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {status === "connected" ? "Live" : "Local"}
            </span>
            <button
              type="button"
              onClick={onSwitchToDesktop}
              aria-label="Switch to desktop infinite canvas"
              title="Switch to full touch-enabled infinite canvas"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 text-[11px] font-medium text-sky-300"
            >
              <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
              Canvas
            </button>
          </div>
        </div>

        {/* Mode & Low-Power Strip */}
        <div className="flex items-center justify-between gap-2">
          <div role="group" aria-label="Workspace mode" className="flex items-center gap-1">
            {(
              [
                { id: "corporate", label: "Clean", icon: Briefcase },
                { id: "focus", label: "Focus", icon: Brain },
                { id: "meeting", label: "Meeting", icon: Video },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = mode === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMode(id as WorkspaceMode)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold border ${
                    active
                      ? "bg-sky-500/20 border-sky-400 text-sky-200"
                      : "bg-slate-950/60 border-slate-800 text-slate-400"
                  }`}
                >
                  <Icon className="w-3 h-3" aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            aria-pressed={lowPower}
            aria-label="Toggle Low-Power mode"
            onClick={() => setLowPower(!lowPower)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold border ${
              lowPower
                ? "bg-amber-500/20 border-amber-400/50 text-amber-300"
                : "bg-slate-950/60 border-slate-800 text-slate-400"
            }`}
          >
            <Zap className="w-3 h-3" aria-hidden="true" />
            Low-Power
          </button>
        </div>
      </header>

      {/* Toast */}
      {capturedToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-24 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full bg-emerald-500 text-slate-950 text-xs font-semibold shadow-xl vc-animate-pop"
        >
          {capturedToast}
        </div>
      )}

      {/* Main Scrollable Content */}
      <main className="flex-1 overflow-y-auto px-4 py-4 pb-24 space-y-4">
        {tab === "tasks" && (
          <div className="space-y-4 vc-animate-slide-up">
            <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-900/70 border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-white">Focus Tasks</h2>
                  <p className="text-xs text-slate-400">
                    {openTasks} remaining · {completedTasks} done
                    {highPriorityOpen > 0 ? ` · ${highPriorityOpen} high` : ""}
                  </p>
                </div>
                <span className="text-lg font-mono font-bold text-emerald-400">
                  {progressPct}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={progressPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Mobile task completion"
                className="h-2 rounded-full bg-slate-800 overflow-hidden"
              >
                <div
                  className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[10px] text-slate-500">
                <span>{readOnly ? "Read-only view" : "Swipe right on any task to complete"}</span>
                <span>{nodes.length} board cards</span>
              </div>

              <div className="grid grid-cols-3 gap-1.5 pt-0.5" role="group" aria-label="Task filter">
                {(["open", "all", "done"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={taskFilter === f}
                    onClick={() => setTaskFilter(f)}
                    className={`py-1.5 rounded-xl text-xs font-semibold capitalize ${
                      taskFilter === f
                        ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                        : "bg-slate-950 text-slate-400 border border-slate-800"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {!readOnly && (
              <div className="flex items-center gap-2">
                <select
                  aria-label="New task priority"
                  value={newTaskPrio}
                  onChange={(e) => setNewTaskPrio(e.target.value as TaskPriority)}
                  className="bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2.5 text-xs font-semibold uppercase text-slate-300 outline-none"
                >
                  <option value="high">High</option>
                  <option value="med">Med</option>
                  <option value="low">Low</option>
                </select>
                <input
                  type="text"
                  aria-label="New task text"
                  value={newTaskText}
                  onChange={(e) => setNewTaskText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleAddTask();
                  }}
                  placeholder="Add a task..."
                  className="flex-1 min-w-0 bg-slate-900 border border-slate-800 focus:border-sky-500 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
                />
                <button
                  type="button"
                  aria-label="Voice dictation for task"
                  onClick={() => startVoiceDictation("task")}
                  title="Voice-to-Task dictation"
                  className={`p-2.5 rounded-xl font-semibold ${
                    listeningTarget === "task"
                      ? "bg-rose-500 text-white animate-pulse"
                      : "bg-slate-800 text-sky-300"
                  }`}
                >
                  {listeningTarget === "task" ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  aria-label="Add task"
                  onClick={handleAddTask}
                  className="p-2.5 rounded-xl bg-emerald-500 text-slate-950 font-semibold"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            )}

            <div className="space-y-2.5">
              {visibleTasks.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 rounded-2xl border border-dashed border-slate-800">
                  All caught up! Add a task above or switch filters.
                </div>
              ) : (
                visibleTasks.map((t) => (
                  <div
                    key={t.key}
                    onClick={t.inspect}
                    onTouchStart={(e) => {
                      const touch = e.touches[0];
                      if (touch) {
                        swipeStartRef.current = { x: touch.clientX, y: touch.clientY, t: performance.now() };
                      }
                    }}
                    onTouchEnd={(e) => {
                      const start = swipeStartRef.current;
                      const touch = e.changedTouches[0];
                      swipeStartRef.current = null;
                      if (!start || !touch) return;
                      handleTaskSwipeEnd(
                        t,
                        touch.clientX - start.x,
                        touch.clientY - start.y,
                        performance.now() - start.t
                      );
                    }}
                    className={`flex items-start gap-3 p-3.5 rounded-2xl border transition-all active:scale-[0.99] ${
                      t.done
                        ? "bg-slate-900/40 border-slate-800/70 opacity-65"
                        : "bg-slate-900/95 border-slate-800"
                    }`}
                  >
                    <button
                      type="button"
                      disabled={readOnly}
                      aria-pressed={t.done}
                      aria-label={t.done ? `Reopen ${t.text}` : `Complete ${t.text}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        t.toggle();
                      }}
                      className={`mt-0.5 w-6 h-6 rounded-lg flex items-center justify-center border shrink-0 disabled:opacity-60 ${
                        t.done
                          ? "bg-emerald-500 border-emerald-400 text-slate-950"
                          : "border-slate-600 bg-slate-950"
                      }`}
                    >
                      {t.done && <Check className="w-4 h-4 stroke-[3]" />}
                    </button>
                    <div className="flex-1 min-w-0">
                      <p
                        className={`text-sm font-medium leading-snug ${
                          t.done ? "line-through text-slate-500" : "text-slate-100"
                        }`}
                      >
                        {t.text}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-slate-400">
                        <span className="truncate max-w-[160px]">{t.sourceTitle}</span>
                        {t.priority === "high" && !t.done && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-bold uppercase">
                            high
                          </span>
                        )}
                        {t.dueDate && (
                          <span className="inline-flex items-center gap-1 text-sky-300">
                            <Calendar className="w-3 h-3" aria-hidden="true" />
                            {t.dueDate}
                          </span>
                        )}
                        {t.subtaskCount && (
                          <span className="inline-flex items-center gap-1 text-emerald-300">
                            <ListChecks className="w-3 h-3" aria-hidden="true" />
                            {t.subtaskCount}
                          </span>
                        )}
                        {t.hasNotes && <FileText className="w-3 h-3 text-slate-400" aria-hidden="true" />}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === "apps" && (
          <div className="space-y-4 vc-animate-slide-up">
            {!readOnly && (
              <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-3.5 space-y-2.5">
                <div className="text-xs font-semibold text-slate-300">Add Utility Mini-App</div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { kind: "calculator", label: "WASM Calc", icon: Calculator },
                      { kind: "timer", label: "Focus Timer", icon: Timer },
                      { kind: "converter", label: "Unit Converter", icon: ArrowLeftRight },
                      { kind: "counter", label: "Goal Counter", icon: Target },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.kind}
                        type="button"
                        onClick={() => {
                          onSpawnMiniApp(item.kind);
                          showToast(`${item.label} added`);
                        }}
                        className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800 active:border-violet-400 text-xs font-medium text-slate-200"
                      >
                        <Icon className="w-4 h-4 text-violet-400" aria-hidden="true" />
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {miniApps.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500 rounded-2xl border border-dashed border-slate-800">
                No utility mini-apps on this board yet.
              </div>
            ) : (
              <div className="space-y-4">
                {miniApps.map((app) => (
                  <div
                    key={app.id}
                    className="rounded-2xl overflow-hidden border border-slate-800 bg-slate-900 shadow-lg"
                  >
                    <div className="px-3.5 py-2 border-b border-slate-800 flex items-center justify-between bg-slate-900">
                      <span className="text-xs font-bold text-white">{app.title}</span>
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-violet-500/15 text-violet-300">
                        {app.appKind}
                      </span>
                    </div>
                    <div className="min-h-[290px]">
                      <MiniAppNode
                        node={app}
                        onPatch={onPatchNode}
                        evaluateExpression={evaluateExpression}
                        readOnly={readOnly}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "sketch" && (
          <div className="space-y-3 vc-animate-slide-up">
            <div className="rounded-2xl bg-slate-900/95 border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <PenTool className="w-4 h-4 text-sky-400" aria-hidden="true" />
                  <h2 className="text-sm font-bold text-white">Smart Sketch Pad</h2>
                </div>
                {recognized && (
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 capitalize">
                    {recognized.kind} · {Math.round(recognized.confidence * 100)}%
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Draw a box, circle, triangle, or line — Rust/WASM classifies the shape off the main
                thread.
              </p>

              <canvas
                ref={sketchCanvasRef}
                width={340}
                height={240}
                aria-label="Sketch pad canvas"
                onPointerDown={handleSketchDown}
                onPointerMove={handleSketchMove}
                onPointerUp={handleSketchUp}
                className="w-full h-[240px] rounded-xl bg-slate-950 border border-slate-800 touch-none"
              />

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={clearSketch}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Clear
                </button>
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={convertSketchToCard}
                  className="flex-1 py-2.5 rounded-xl bg-sky-500 disabled:opacity-40 text-slate-950 text-xs font-bold"
                >
                  Send Shape as Board Card
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === "capture" && (
          <div className="space-y-4 vc-animate-slide-up">
            <div className="rounded-2xl bg-slate-900/95 border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <StickyNote className="w-4 h-4 text-amber-300" aria-hidden="true" />
                  <h2 className="text-sm font-bold text-white">Quick Capture to Canvas</h2>
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    aria-label="Voice dictation for note"
                    onClick={() => startVoiceDictation("note")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                      listeningTarget === "note"
                        ? "bg-rose-500 text-white animate-pulse"
                        : "bg-slate-800 text-sky-300"
                    }`}
                  >
                    {listeningTarget === "note" ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    {listeningTarget === "note" ? "Listening..." : "Voice"}
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Drop a synced sticky card straight onto your shared board.
              </p>
              <input
                type="text"
                readOnly={readOnly}
                disabled={readOnly}
                aria-label="Note title"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Card title..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-sky-500 disabled:opacity-60"
              />
              <textarea
                rows={4}
                readOnly={readOnly}
                disabled={readOnly}
                aria-label="Note body"
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                placeholder="Write a quick idea, link, or meeting note..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-slate-100 outline-none focus:border-sky-500 resize-none disabled:opacity-60"
              />
              <button
                type="button"
                disabled={readOnly}
                onClick={handleCaptureNote}
                className="w-full py-2.5 rounded-xl bg-sky-500 disabled:opacity-40 text-slate-950 text-sm font-bold"
              >
                Send to Board
              </button>
            </div>
          </div>
        )}

        {tab === "rooms" && (
          <div className="space-y-4 vc-animate-slide-up">
            <div className="rounded-2xl bg-slate-900/95 border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Live Room
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
                  <Users className="w-3.5 h-3.5" aria-hidden="true" />
                  {peers.length + 1} online
                </span>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly={readOnly}
                  disabled={readOnly}
                  aria-label="Display name"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  onBlur={() => {
                    if (!readOnly && nameInput.trim()) onUpdateUserName(nameInput.trim());
                  }}
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none disabled:opacity-60"
                  placeholder="Your display name"
                />
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-500 text-white text-xs font-semibold"
                >
                  <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Share
                </button>
              </div>

              <button
                type="button"
                onClick={onOpenNewWindow}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-800 text-xs font-semibold text-slate-200"
              >
                <AppWindow className="w-4 h-4 text-sky-400" aria-hidden="true" />
                Open Blank Room in New Tab
              </button>
            </div>

            <div className="rounded-2xl bg-slate-900/95 border border-slate-800 p-4 space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Launch Template in New Tab
              </div>
              {BOARD_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onOpenTemplateInNewWindow(tpl.id)}
                  className="w-full flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-950 border border-slate-800 text-left"
                >
                  <div>
                    <div className="text-xs font-semibold text-white">{tpl.name}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{tpl.description}</div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-violet-400 shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Thumb-Friendly 5-Tab Bottom Navigation */}
      <nav
        aria-label="Mobile workspace navigation"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-800 bg-slate-900/95 backdrop-blur-xl pb-safe"
      >
        <div role="tablist" className="grid grid-cols-5">
        {(
          [
            { id: "tasks", label: "Tasks", icon: CheckSquare, badge: openTasks },
            { id: "apps", label: "Apps", icon: Blocks, badge: miniApps.length },
            { id: "sketch", label: "Sketch", icon: PenTool },
            { id: "capture", label: "Note", icon: Sparkles },
            { id: "rooms", label: "Room", icon: Users },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`relative flex flex-col items-center justify-center py-2.5 gap-1 text-[10px] font-medium transition-colors ${
                active ? "text-sky-400" : "text-slate-400"
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span>{item.label}</span>
              {"badge" in item && item.badge > 0 && (
                <span className="absolute top-1.5 right-2 text-[9px] font-mono px-1.5 rounded-full bg-emerald-500/20 text-emerald-300">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
        </div>
      </nav>
    </div>
  );
}
