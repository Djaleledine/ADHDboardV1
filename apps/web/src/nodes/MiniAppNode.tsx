"use client";

import React, { useEffect, useRef, useState } from "react";
import type { MiniAppKind, MiniAppNodeData } from "@velocanvas/sync";
import {
  ArrowLeftRight,
  Calculator,
  Hash,
  Pause,
  Play,
  RotateCcw,
  Timer,
} from "lucide-react";

export type ExpressionEvaluator = (
  expr: string
) => Promise<{ ok: boolean; formatted: string }>;

export interface MiniAppNodeProps {
  node: MiniAppNodeData;
  onPatch: (id: string, patch: Partial<MiniAppNodeData>) => void;
  evaluateExpression?: ExpressionEvaluator;
  readOnly?: boolean;
}

const APP_TABS: {
  id: Exclude<MiniAppKind, "workflow">;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "calculator", label: "Calc", icon: Calculator },
  { id: "timer", label: "Timer", icon: Timer },
  { id: "converter", label: "Units", icon: ArrowLeftRight },
  { id: "counter", label: "Count", icon: Hash },
];

export function MiniAppNode({
  node,
  onPatch,
  evaluateExpression,
  readOnly = false,
}: MiniAppNodeProps) {
  const safeState: Record<string, unknown> =
    node.state && typeof node.state === "object" ? node.state : {};

  const switchApp = (appKind: Exclude<MiniAppKind, "workflow">) => {
    if (readOnly) return;
    onPatch(node.id, { appKind });
  };

  const patchState = (partial: Record<string, unknown>) => {
    if (readOnly) return;
    onPatch(node.id, { state: { ...safeState, ...partial } });
  };

  return (
    <div className="flex flex-col h-full bg-[var(--vc-surface)] text-[var(--vc-text)]">
      {/* Mini-App Switcher */}
      <div
        role="tablist"
        aria-label="Mini-app utilities"
        data-wheel-trap="true"
        className="flex items-center gap-1 px-2 py-1 border-b border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] overflow-x-auto overscroll-contain shrink-0"
      >
        {APP_TABS.map(({ id, label, icon: Icon }) => {
          const active = node.appKind === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={`${label} mini-app`}
              disabled={readOnly}
              onClick={() => switchApp(id)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium shrink-0 transition-all disabled:opacity-60 ${
                active
                  ? "bg-sky-500/20 text-[var(--vc-accent)] border border-sky-500/40"
                  : "text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)]"
              }`}
            >
              <Icon className="w-3 h-3" />
              {label}
            </button>
          );
        })}
      </div>

      {/* Active Mini-App Body */}
      <div
        data-wheel-trap="true"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5"
      >
        {node.appKind === "calculator" && (
          <CalculatorApp
            state={safeState}
            onChange={patchState}
            evaluateExpression={evaluateExpression}
            readOnly={readOnly}
          />
        )}
        {node.appKind === "workflow" && (
          <div className="flex flex-col items-center justify-center h-full text-center gap-3 p-3">
            <p className="text-xs text-[var(--vc-text-muted)] leading-relaxed">
              The simulated workflow runner has been retired. Use real Rust/WASM Data-Flow edges,
              Checklists, or Kanban cards instead, or switch this card to a live utility:
            </p>
            {!readOnly && (
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {APP_TABS.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => switchApp(id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--vc-surface-elevated)] hover:bg-sky-500/20 hover:text-[var(--vc-accent)] border border-[var(--vc-border)] text-xs text-[var(--vc-text)]"
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {node.appKind === "timer" && (
          <FocusTimerApp state={safeState} onChange={patchState} readOnly={readOnly} />
        )}
        {node.appKind === "converter" && (
          <UnitConverterApp state={safeState} onChange={patchState} readOnly={readOnly} />
        )}
        {node.appKind === "counter" && (
          <CounterApp state={safeState} onChange={patchState} readOnly={readOnly} />
        )}
      </div>
    </div>
  );
}

/* ==================== 1. CALCULATOR MINI-APP (RUST/WASM) ==================== */
function CalculatorApp({
  state,
  onChange,
  evaluateExpression,
  readOnly,
}: {
  state: Record<string, unknown>;
  onChange: (p: Record<string, unknown>) => void;
  evaluateExpression?: ExpressionEvaluator;
  readOnly: boolean;
}) {
  const expr = typeof state.expr === "string" ? state.expr : "";
  const result = typeof state.result === "string" ? state.result : "0";
  const history = Array.isArray(state.history) ? (state.history as string[]) : [];
  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);

  const press = async (key: string) => {
    if (readOnly || evaluating) return;
    setEvalError(null);
    if (key === "C") {
      onChange({ expr: "", result: "0" });
      return;
    }
    if (key === "⌫") {
      onChange({ expr: expr.slice(0, -1) });
      return;
    }
    if (key === "=") {
      const targetExpr = (expr || result).trim();
      if (!targetExpr) return;
      if (!evaluateExpression) {
        setEvalError("WASM calculator engine unavailable.");
        return;
      }
      setEvaluating(true);
      try {
        const res = await evaluateExpression(targetExpr);
        if (!res.ok) {
          setEvalError(res.formatted || "Invalid expression");
          onChange({ result: "Error" });
        } else {
          const entry = `${targetExpr} = ${res.formatted}`;
          onChange({
            expr: res.formatted,
            result: res.formatted,
            history: [entry, ...history].slice(0, 6),
          });
        }
      } catch (err) {
        setEvalError(err instanceof Error ? err.message : "Evaluation failed");
        onChange({ result: "Error" });
      } finally {
        setEvaluating(false);
      }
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
    <div className="flex flex-col h-full min-h-0 gap-2">
      <div className="rounded-xl bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)] px-3 py-1.5 text-right shrink-0">
        <input
          type="text"
          value={expr}
          readOnly={readOnly}
          disabled={readOnly}
          aria-label="Calculator expression"
          onChange={(e) => onChange({ expr: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter") void press("=");
          }}
          placeholder="0"
          className="w-full bg-transparent text-right text-xs font-mono text-[var(--vc-text-muted)] outline-none disabled:opacity-60"
        />
        <div
          aria-live="polite"
          className="text-lg font-mono font-bold text-[var(--vc-text)] truncate mt-0.5 leading-tight"
        >
          {evaluating ? "..." : result}
        </div>
        {evalError && (
          <div role="alert" className="text-[10px] text-[var(--vc-danger)] mt-0.5 truncate">
            {evalError}
          </div>
        )}
      </div>

      <div className="grid grid-cols-4 grid-rows-5 gap-1.5 flex-1 min-h-0">
        {keys.map((k) => {
          const isOp = ["/", "*", "-", "+"].includes(k);
          const isEq = k === "=";
          const isClear = k === "C" || k === "⌫";
          return (
            <button
              key={k}
              type="button"
              disabled={readOnly || evaluating}
              aria-label={k === "C" ? "Clear" : k === "⌫" ? "Backspace" : k === "=" ? "Evaluate" : k}
              onClick={() => void press(k)}
              className={`min-h-[32px] py-1.5 rounded-lg text-xs font-mono font-semibold transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center ${
                isEq
                  ? "bg-sky-500 hover:bg-sky-400 text-slate-950"
                  : isOp
                    ? "bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-400 border border-indigo-500/30"
                    : isClear
                      ? "bg-rose-500/15 hover:bg-rose-500/25 text-[var(--vc-danger)]"
                      : "bg-[var(--vc-surface-elevated)] hover:bg-[var(--vc-surface-hover)] text-[var(--vc-text)] border border-[var(--vc-border)]"
              }`}
            >
              {k}
            </button>
          );
        })}
      </div>

      {history.length > 0 && (
        <div
          data-wheel-trap="true"
          className="pt-1 border-t border-[var(--vc-border)] space-y-0.5 max-h-12 overflow-y-auto overscroll-contain shrink-0"
        >
          {history.slice(0, 3).map((h, i) => (
            <div key={i} className="text-[10px] font-mono text-[var(--vc-text-muted)] truncate text-right">
              {h}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ==================== 2. FOCUS TIMER MINI-APP ==================== */
function FocusTimerApp({
  state,
  onChange,
  readOnly,
}: {
  state: Record<string, unknown>;
  onChange: (p: Record<string, unknown>) => void;
  readOnly: boolean;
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
          if (!readOnly) onChange({ sessions: sessions + 1 });
          return durationSec;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [running, durationSec, sessions, onChange, readOnly]);

  const setPreset = (mins: number) => {
    setRunning(false);
    const secs = mins * 60;
    setRemaining(secs);
    if (!readOnly) onChange({ durationSec: secs });
  };

  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const pct = Math.max(
    0,
    Math.min(100, ((durationSec - remaining) / Math.max(1, durationSec)) * 100)
  );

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
            disabled={readOnly}
            aria-label={`Set timer to ${p.mins} minutes`}
            onClick={() => setPreset(p.mins)}
            className="px-2.5 py-1 rounded-lg bg-[var(--vc-surface-elevated)] hover:bg-[var(--vc-surface-hover)] border border-[var(--vc-border)] text-[11px] font-mono text-[var(--vc-text)] disabled:opacity-50"
          >
            {p.label}
          </button>
        ))}
      </div>

      <div aria-live="off" className="text-4xl font-mono font-bold tracking-wider text-[var(--vc-text)]">
        {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
      </div>

      <div className="w-full h-1.5 rounded-full bg-[var(--vc-border)] overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setRunning((r) => !r)}
          aria-label={running ? "Pause timer" : "Start timer"}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold"
        >
          {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          {running ? "Pause" : "Start"}
        </button>
        <button
          type="button"
          aria-label="Reset timer"
          onClick={() => {
            setRunning(false);
            setRemaining(durationSec);
          }}
          className="p-2 rounded-xl bg-[var(--vc-surface-elevated)] hover:bg-[var(--vc-surface-hover)] border border-[var(--vc-border)] text-[var(--vc-text)]"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
      <span className="text-[11px] text-[var(--vc-text-muted)]">Sessions completed: {sessions}</span>
    </div>
  );
}

/* ==================== 3. UNIT CONVERTER MINI-APP ==================== */
function UnitConverterApp({
  state,
  onChange,
  readOnly,
}: {
  state: Record<string, unknown>;
  onChange: (p: Record<string, unknown>) => void;
  readOnly: boolean;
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
            disabled={readOnly}
            aria-pressed={category === c}
            onClick={() => onChange({ category: c })}
            className={`py-1 rounded-lg text-[10px] uppercase font-bold border disabled:opacity-60 ${
              category === c
                ? "bg-sky-500/20 border-sky-400 text-[var(--vc-accent)]"
                : "bg-[var(--vc-surface-elevated)] border-[var(--vc-border)] text-[var(--vc-text-muted)]"
            }`}
          >
            {c}
          </button>
        ))}
      </div>
      <input
        type="number"
        value={value}
        readOnly={readOnly}
        disabled={readOnly}
        aria-label="Value to convert"
        onChange={(e) => onChange({ value: e.target.value })}
        className="w-full bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)] rounded-xl px-3 py-2 text-sm font-mono text-[var(--vc-text)] outline-none focus:border-[var(--vc-accent)] disabled:opacity-60"
      />
      <div className="space-y-1.5">
        {(conversions[category] ?? conversions.length!).map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)] text-xs"
          >
            <span className="text-[var(--vc-text-muted)]">{row.label}</span>
            <span className="font-mono font-semibold text-[var(--vc-success)]">{row.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==================== 4. HABIT / GOAL COUNTER MINI-APP ==================== */
function CounterApp({
  state,
  onChange,
  readOnly,
}: {
  state: Record<string, unknown>;
  onChange: (p: Record<string, unknown>) => void;
  readOnly: boolean;
}) {
  const count = typeof state.count === "number" ? state.count : 0;
  const target = typeof state.target === "number" ? state.target : 10;
  const pct = Math.min(100, Math.round((count / Math.max(1, target)) * 100));

  return (
    <div className="flex flex-col items-center justify-center h-full gap-3">
      <div aria-live="polite" className="text-4xl font-mono font-bold text-[var(--vc-text)]">
        {count}
      </div>
      <div className="w-full space-y-1">
        <div className="flex justify-between text-[11px] text-[var(--vc-text-muted)]">
          <span>Goal: {target}</span>
          <span className="text-[var(--vc-success)] font-mono">{pct}%</span>
        </div>
        <div className="h-2 rounded-full bg-[var(--vc-border)] overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-violet-400 to-emerald-400 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={readOnly}
          aria-label="Decrement counter"
          onClick={() => onChange({ count: Math.max(0, count - 1) })}
          className="w-10 h-10 rounded-xl bg-[var(--vc-surface-elevated)] hover:bg-[var(--vc-surface-hover)] border border-[var(--vc-border)] text-lg font-bold text-[var(--vc-text)] disabled:opacity-50"
        >
          -
        </button>
        <button
          type="button"
          disabled={readOnly}
          aria-label="Increment counter"
          onClick={() => onChange({ count: count + 1 })}
          className="w-12 h-10 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-lg font-bold disabled:opacity-50"
        >
          +
        </button>
        <button
          type="button"
          disabled={readOnly}
          aria-label="Reset counter"
          onClick={() => onChange({ count: 0 })}
          className="px-2.5 h-10 rounded-xl bg-[var(--vc-surface-elevated)] hover:bg-[var(--vc-surface-hover)] border border-[var(--vc-border)] text-xs text-[var(--vc-text-muted)] disabled:opacity-50"
        >
          Reset
        </button>
      </div>
    </div>
  );
}
