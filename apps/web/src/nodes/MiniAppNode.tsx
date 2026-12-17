"use client";

import React, { useEffect, useRef, useState } from "react";
import type { MiniAppKind, MiniAppNodeData, WorkflowStep } from "@velocanvas/sync";
import { evaluateExpressionLocal } from "../canvas/rust-parity";
import {
  ArrowLeftRight,
  Calculator,
  CheckCircle2,
  Hash,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Trash2,
  Workflow,
} from "lucide-react";

interface MiniAppNodeProps {
  node: MiniAppNodeData;
  onPatch: (id: string, patch: Partial<MiniAppNodeData>) => void;
}

const APP_TABS: { id: MiniAppKind; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "calculator", label: "Calc", icon: Calculator },
  { id: "workflow", label: "Flow", icon: Workflow },
  { id: "timer", label: "Timer", icon: Timer },
  { id: "converter", label: "Units", icon: ArrowLeftRight },
  { id: "counter", label: "Count", icon: Hash },
];


function safeEvalMath(expr: string): string {
  const res = evaluateExpressionLocal(expr);
  return res.ok ? res.formatted : "Error";
}

export function MiniAppNode({ node, onPatch }: MiniAppNodeProps) {
  const safeState: Record<string, unknown> =
    node.state && typeof node.state === "object" ? node.state : {};

  const switchApp = (appKind: MiniAppKind) => {
    onPatch(node.id, { appKind });
  };

  const patchState = (partial: Record<string, unknown>) => {
    onPatch(node.id, { state: { ...safeState, ...partial } });
  };

  return (
    <div className="flex flex-col h-full bg-slate-950/90 text-slate-100">
      {/* Mini-App Switcher */}
      <div className="flex items-center gap-1 px-2 py-1.5 border-b border-slate-800/80 bg-slate-900/70 overflow-x-auto">
        {APP_TABS.map(({ id, label, icon: Icon }) => {
          const active = node.appKind === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => switchApp(id)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium shrink-0 transition-all ${
                active
                  ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
              }`}
            >
              <Icon className="w-3 h-3" />
              {label}
            </button>
          );
        })}
      </div>

      {/* Active Mini-App Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3">
        {node.appKind === "calculator" && (
          <CalculatorApp state={safeState} onChange={patchState} />
        )}
        {node.appKind === "workflow" && (
          <WorkflowRunnerApp state={safeState} onChange={patchState} />
        )}
        {node.appKind === "timer" && (
          <FocusTimerApp state={safeState} onChange={patchState} />
        )}
        {node.appKind === "converter" && (
          <UnitConverterApp state={safeState} onChange={patchState} />
        )}
        {node.appKind === "counter" && (
          <CounterApp state={safeState} onChange={patchState} />
        )}
      </div>
    </div>
  );
}

/* ==================== 1. CALCULATOR MINI-APP ==================== */
function CalculatorApp({
  state,
  onChange,
}: {
  state: Record<string, unknown>;
  onChange: (p: Record<string, unknown>) => void;
}) {
  const expr = typeof state.expr === "string" ? state.expr : "";
  const result = typeof state.result === "string" ? state.result : "0";
  const history = Array.isArray(state.history) ? (state.history as string[]) : [];

  const press = (key: string) => {
    if (key === "C") {
      onChange({ expr: "", result: "0" });
      return;
    }
    if (key === "⌫") {
      onChange({ expr: expr.slice(0, -1) });
      return;
    }
    if (key === "=") {
      const res = safeEvalMath(expr || result);
      const entry = `${expr || result} = ${res}`;
      onChange({
        expr: res === "Error" ? expr : res,
        result: res,
        history: [entry, ...history].slice(0, 6),
      });
      return;
    }
    onChange({ expr: expr + key });
  };

  const keys = [
    "C", "(", ")", "/",
    "7", "8", "9", "*",
    "4", "5", "6", "-",
    "1", "2", "3", "+",
    "0", ".", "⌫", "=",
  ];

  return (
    <div className="flex flex-col h-full gap-2.5">
      <div className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-right">
        <input
          type="text"
          value={expr}
          onChange={(e) => onChange({ expr: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") press("=");
          }}
          placeholder="0"
          className="w-full bg-transparent text-right text-xs font-mono text-slate-400 outline-none"
        />
        <div className="text-xl font-mono font-bold text-white truncate mt-0.5">{result}</div>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {keys.map((k) => {
          const isOp = ["/", "*", "-", "+"].includes(k);
          const isEq = k === "=";
          const isClear = k === "C" || k === "⌫";
          return (
            <button
              key={k}
              type="button"
              onClick={() => press(k)}
              className={`py-2 rounded-lg text-xs font-mono font-semibold transition-all active:scale-95 ${
                isEq
                  ? "bg-sky-500 hover:bg-sky-400 text-slate-950"
                  : isOp
                    ? "bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/30"
                    : isClear
                      ? "bg-rose-500/15 hover:bg-rose-500/25 text-rose-300"
                      : "bg-slate-900 hover:bg-slate-800 text-slate-100 border border-slate-800"
              }`}
            >
              {k}
            </button>
          );
        })}
      </div>

      {history.length > 0 && (
        <div className="pt-1 border-t border-slate-800/80 space-y-0.5">
          {history.slice(0, 3).map((h, i) => (
            <div key={i} className="text-[10px] font-mono text-slate-500 truncate text-right">
              {h}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ==================== 2. WORKFLOW PIPELINE RUNNER ==================== */
const DEFAULT_STEPS: WorkflowStep[] = [
  { id: "s1", label: "Trigger: New Task Added", kind: "trigger", detail: "Watches board cross-lists", enabled: true },
  { id: "s2", label: "Check High Priority", kind: "condition", detail: "priority === 'high'", enabled: true },
  { id: "s3", label: "Notify Team Room", kind: "notify", detail: "Broadcast live status pulse", enabled: true },
];

const KIND_BADGE: Record<WorkflowStep["kind"], string> = {
  trigger: "bg-violet-500/20 text-violet-300 border-violet-500/30",
  condition: "bg-amber-500/20 text-amber-300 border-amber-500/30",
  action: "bg-sky-500/20 text-sky-300 border-sky-500/30",
  notify: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
};

function WorkflowRunnerApp({
  state,
  onChange,
}: {
  state: Record<string, unknown>;
  onChange: (p: Record<string, unknown>) => void;
}) {
  const steps: WorkflowStep[] = Array.isArray(state.steps)
    ? (state.steps as WorkflowStep[])
    : DEFAULT_STEPS;
  const lastLog = typeof state.lastLog === "string" ? state.lastLog : "";

  const [newLabel, setNewLabel] = useState("");
  const [newKind, setNewKind] = useState<WorkflowStep["kind"]>("action");
  const [runningIdx, setRunningIdx] = useState<number | null>(null);
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());

  const addStep = () => {
    const label = newLabel.trim();
    if (!label) return;
    onChange({
      steps: [
        ...steps,
        { id: crypto.randomUUID().slice(0, 8), label, kind: newKind, detail: "Custom step", enabled: true },
      ],
    });
    setNewLabel("");
  };

  const runPipeline = async () => {
    setCompletedIds(new Set());
    const logs: string[] = [];
    const active = steps.filter((s) => s.enabled);
    for (let i = 0; i < active.length; i++) {
      const step = active[i]!;
      setRunningIdx(i);
      await new Promise((r) => setTimeout(r, 340));
      setCompletedIds((prev) => new Set(prev).add(step.id));
      logs.push(`✓ [${step.kind.toUpperCase()}] ${step.label}`);
    }
    setRunningIdx(null);
    onChange({
      lastLog: `${logs.join("\n")}\nCompleted ${active.length} steps at ${new Date().toLocaleTimeString()}`,
    });
  };

  return (
    <div className="flex flex-col h-full gap-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-slate-300">
          {steps.filter((s) => s.enabled).length} active steps
        </span>
        <button
          type="button"
          disabled={runningIdx !== null}
          onClick={() => void runPipeline()}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-[11px] font-bold transition-all active:scale-95"
        >
          <Play className="w-3 h-3" />
          {runningIdx !== null ? "Running..." : "Run Flow"}
        </button>
      </div>

      <div className="space-y-1.5 flex-1 overflow-y-auto">
        {steps.map((step, i) => {
          const isRunning = runningIdx === i;
          const isDone = completedIds.has(step.id);
          return (
            <div
              key={step.id}
              className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border transition-all ${
                isRunning
                  ? "bg-sky-500/15 border-sky-400 shadow-lg shadow-sky-500/15"
                  : isDone
                    ? "bg-emerald-500/10 border-emerald-500/40"
                    : "bg-slate-900/90 border-slate-800"
              }`}
            >
              <span className={`text-[9px] uppercase font-bold px-1.5 py-0.5 rounded border ${KIND_BADGE[step.kind]}`}>
                {step.kind}
              </span>
              <span className="flex-1 text-xs text-slate-100 truncate">{step.label}</span>
              {isDone && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
              <button
                type="button"
                onClick={() => onChange({ steps: steps.filter((s) => s.id !== step.id) })}
                className="p-0.5 text-slate-500 hover:text-rose-400"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-1.5">
        <select
          value={newKind}
          onChange={(e) => setNewKind(e.target.value as WorkflowStep["kind"])}
          className="bg-slate-900 border border-slate-800 rounded-lg px-1.5 py-1 text-[10px] uppercase text-slate-300 outline-none"
        >
          <option value="trigger">Trigger</option>
          <option value="condition">Check</option>
          <option value="action">Action</option>
          <option value="notify">Notify</option>
        </select>
        <input
          type="text"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") addStep();
          }}
          placeholder="Add workflow step..."
          className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs text-white outline-none focus:border-sky-400"
        />
        <button
          type="button"
          onClick={addStep}
          className="p-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {lastLog && (
        <pre className="max-h-20 overflow-y-auto rounded-lg bg-slate-900/90 border border-slate-800 p-2 text-[10px] font-mono text-emerald-300 whitespace-pre-wrap">
          {lastLog}
        </pre>
      )}
    </div>
  );
}

/* ==================== 3. FOCUS TIMER MINI-APP ==================== */
function FocusTimerApp({
  state,
  onChange,
}: {
  state: Record<string, unknown>;
  onChange: (p: Record<string, unknown>) => void;
}) {
  const durationSec = typeof state.durationSec === "number" ? state.durationSec : 1500;
  const sessions = typeof state.sessions === "number" ? state.sessions : 0;
  const [remaining, setRemaining] = useState(durationSec);
  const [running, setRunning] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!running) return;
    intervalRef.current = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          setRunning(false);
          onChange({ sessions: sessions + 1 });
          return durationSec;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [running, durationSec, sessions, onChange]);

  const setPreset = (mins: number) => {
    setRunning(false);
    const secs = mins * 60;
    setRemaining(secs);
    onChange({ durationSec: secs });
  };

  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const pct = Math.max(0, Math.min(100, ((durationSec - remaining) / Math.max(1, durationSec)) * 100));

  return (
    <div className="flex flex-col items-center justify-center h-full gap-3">
      <div className="flex items-center gap-1.5">
        {[
          { label: "25m", mins: 25 },
          { label: "50m", mins: 50 },
          { label: "5m", mins: 5 },
        ].map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => setPreset(p.mins)}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] font-mono text-slate-300"
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="text-4xl font-mono font-bold tracking-wider text-white">
        {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
      </div>

      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setRunning((r) => !r)}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold"
        >
          {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          {running ? "Pause" : "Start"}
        </button>
        <button
          type="button"
          onClick={() => {
            setRunning(false);
            setRemaining(durationSec);
          }}
          className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
      <span className="text-[11px] text-slate-400">Sessions completed: {sessions}</span>
    </div>
  );
}

/* ==================== 4. UNIT CONVERTER MINI-APP ==================== */
function UnitConverterApp({
  state,
  onChange,
}: {
  state: Record<string, unknown>;
  onChange: (p: Record<string, unknown>) => void;
}) {
  const category = typeof state.category === "string" ? state.category : "length";
  const value = typeof state.value === "string" ? state.value : "1";
  const num = parseFloat(value) || 0;

  const conversions: Record<string, { label: string; value: string }[]> = {
    length: [
      { label: "Meters -> Feet", value: `${(num * 3.28084).toFixed(3)} ft` },
      { label: "Kilometers -> Miles", value: `${(num * 0.621371).toFixed(3)} mi` },
      { label: "Centimeters -> Inches", value: `${(num * 0.393701).toFixed(3)} in` },
    ],
    weight: [
      { label: "Kilograms -> Pounds", value: `${(num * 2.20462).toFixed(3)} lb` },
      { label: "Grams -> Ounces", value: `${(num * 0.035274).toFixed(3)} oz` },
    ],
    temp: [
      { label: "°C -> °F", value: `${((num * 9) / 5 + 32).toFixed(2)} °F` },
      { label: "°F -> °C", value: `${(((num - 32) * 5) / 9).toFixed(2)} °C` },
      { label: "°C -> Kelvin", value: `${(num + 273.15).toFixed(2)} K` },
    ],
    data: [
      { label: "GB -> MB", value: `${(num * 1024).toFixed(1)} MB` },
      { label: "MB -> KB", value: `${(num * 1024).toFixed(1)} KB` },
      { label: "TB -> GB", value: `${(num * 1024).toFixed(1)} GB` },
    ],
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="grid grid-cols-4 gap-1">
        {(["length", "weight", "temp", "data"] as const).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onChange({ category: c })}
            className={`py-1 rounded-lg text-[10px] uppercase font-bold border ${
              category === c
                ? "bg-sky-500/20 border-sky-400 text-sky-300"
                : "bg-slate-900 border-slate-800 text-slate-400"
            }`}
          >
            {c}
          </button>
        ))}
      </div>
      <input
        type="number"
        value={value}
        onChange={(e) => onChange({ value: e.target.value })}
        className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-sm font-mono text-white outline-none focus:border-sky-400"
      />
      <div className="space-y-1.5">
        {(conversions[category] ?? conversions.length!).map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-xs"
          >
            <span className="text-slate-400">{row.label}</span>
            <span className="font-mono font-semibold text-emerald-300">{row.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==================== 5. HABIT / GOAL COUNTER MINI-APP ==================== */
function CounterApp({
  state,
  onChange,
}: {
  state: Record<string, unknown>;
  onChange: (p: Record<string, unknown>) => void;
}) {
  const count = typeof state.count === "number" ? state.count : 0;
  const target = typeof state.target === "number" ? state.target : 10;
  const pct = Math.min(100, Math.round((count / Math.max(1, target)) * 100));

  return (
    <div className="flex flex-col items-center justify-center h-full gap-3">
      <div className="text-4xl font-mono font-bold text-white">{count}</div>
      <div className="w-full space-y-1">
        <div className="flex justify-between text-[11px] text-slate-400">
          <span>Goal: {target}</span>
          <span className="text-emerald-400 font-mono">{pct}%</span>
        </div>
        <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-violet-400 to-emerald-400 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange({ count: Math.max(0, count - 1) })}
          className="w-10 h-10 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-lg font-bold"
        >
          -
        </button>
        <button
          type="button"
          onClick={() => onChange({ count: count + 1 })}
          className="w-12 h-10 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-lg font-bold"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => onChange({ count: 0 })}
          className="px-2.5 h-10 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-400"
        >
          Reset
        </button>
      </div>
    </div>
  );
}
