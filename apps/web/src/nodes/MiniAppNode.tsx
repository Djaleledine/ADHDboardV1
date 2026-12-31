"use client";

import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MiniAppKind, MiniAppNodeData, SliderParam } from "@velocanvas/sync";
import {
  AlertTriangle,
  ArrowLeftRight,
  Calculator,
  Check,
  Hash,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Send,
  Settings2,
  SlidersHorizontal,
  Timer,
  Trash2,
  Variable,
  X,
} from "lucide-react";
import { evaluateFormulaLocal, variablesToNumericMap } from "../dataflow/adapters";
import {
  extractFirstNumber,
  formatNumberCompact,
  sanitizeVariableName,
} from "../dataflow/errors";
import { useTransfer } from "../components/dataflow/TransferContext";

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
  { id: "slider", label: "Sliders", icon: SlidersHorizontal },
  { id: "timer", label: "Timer", icon: Timer },
  { id: "converter", label: "Units", icon: ArrowLeftRight },
  { id: "counter", label: "Count", icon: Hash },
];

const DEFAULT_SLIDER_PARAMS: SliderParam[] = [
  {
    id: "param-seats",
    name: "seats",
    label: "Seats",
    value: 50,
    min: 1,
    max: 500,
    step: 1,
    unit: "seats",
    kind: "slider",
  },
  {
    id: "param-hourly-rate",
    name: "hourly_rate",
    label: "Hourly Rate",
    value: 120,
    min: 10,
    max: 500,
    step: 5,
    unit: "€/h",
    kind: "slider",
  },
  {
    id: "param-discount",
    name: "discount",
    label: "Discount",
    value: 0.15,
    min: 0,
    max: 0.6,
    step: 0.01,
    unit: "ratio",
    kind: "slider",
  },
];

function makeParamId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `param-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `param-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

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
    <div
      className="flex flex-col h-full"
      style={{ backgroundColor: "var(--vc-surface)", color: "var(--vc-text)" }}
    >
      {/* Mini-App Switcher */}
      <div
        role="tablist"
        aria-label="Mini-app utilities"
        data-wheel-trap="true"
        className="flex items-center gap-1 px-2 py-1 border-b overflow-x-auto overscroll-contain shrink-0"
        style={{
          borderColor: "var(--vc-border)",
          backgroundColor: "var(--vc-surface-elevated)",
        }}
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
            nodeId={node.id}
            nodeTitle={node.title}
            state={safeState}
            onChange={patchState}
            evaluateExpression={evaluateExpression}
            readOnly={readOnly}
          />
        )}
        {node.appKind === "slider" && (
          <SliderConfiguratorApp
            nodeId={node.id}
            state={safeState}
            onChange={patchState}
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
          <FocusTimerApp
            nodeId={node.id}
            nodeTitle={node.title}
            state={safeState}
            onChange={patchState}
            readOnly={readOnly}
          />
        )}
        {node.appKind === "converter" && (
          <UnitConverterApp state={safeState} onChange={patchState} readOnly={readOnly} />
        )}
        {node.appKind === "counter" && (
          <CounterApp
            nodeId={node.id}
            nodeTitle={node.title}
            state={safeState}
            onChange={patchState}
            readOnly={readOnly}
          />
        )}
      </div>
    </div>
  );
}

/* ==================== 1. CALCULATOR MINI-APP (VARIABLE-AWARE) ==================== */
function CalculatorApp({
  nodeId,
  nodeTitle,
  state,
  onChange,
  evaluateExpression,
  readOnly,
}: {
  nodeId: string;
  nodeTitle: string;
  state: Record<string, unknown>;
  onChange: (p: Record<string, unknown>) => void;
  evaluateExpression?: ExpressionEvaluator;
  readOnly: boolean;
}) {
  const { variables, updateVariable, openSendViaArrow } = useTransfer();
  const expr = typeof state.expr === "string" ? state.expr : "";
  const persistedResult = typeof state.result === "string" ? state.result : "0";
  const history = Array.isArray(state.history) ? (state.history as string[]) : [];
  const [evaluating, setEvaluating] = useState(false);
  const [editingVarName, setEditingVarName] = useState<string | null>(null);
  const [varEditDraft, setVarEditDraft] = useState("");
  const [wasmError, setWasmError] = useState<{ message: string; tip?: string } | null>(null);

  const numericVars = useMemo(() => variablesToNumericMap(variables), [variables]);
  const variableEntries = useMemo(
    () =>
      Object.entries(variables)
        .filter(([, entry]) => entry && Number.isFinite(entry.value))
        .sort(([a], [b]) => a.localeCompare(b)),
    [variables]
  );

  const liveOutcome = useMemo(() => {
    const trimmed = expr.trim();
    if (!trimmed) return null;
    return evaluateFormulaLocal(trimmed, numericVars);
  }, [expr, numericVars]);

  const displayedResult = evaluating
    ? "..."
    : liveOutcome
      ? liveOutcome.formatted
      : persistedResult;

  const activeError =
    wasmError ??
    (liveOutcome && !liveOutcome.ok
      ? {
          message: liveOutcome.errorMessage || "Invalid expression",
          tip: liveOutcome.tip,
        }
      : null);

  const numericResult = useMemo(() => {
    if (liveOutcome?.ok && Number.isFinite(liveOutcome.value)) {
      return liveOutcome.value;
    }
    return extractFirstNumber(persistedResult) ?? 0;
  }, [liveOutcome, persistedResult]);

  const insertVariable = (name: string) => {
    if (readOnly) return;
    setWasmError(null);
    const trimmedRight = expr.trimEnd();
    const needsSpace = trimmedRight.length > 0 && /[a-zA-Z0-9_)]$/.test(trimmedRight);
    const nextExpr = needsSpace ? `${trimmedRight} * ${name}` : `${expr}${name}`;
    onChange({ expr: nextExpr });
  };

  const commitVarEdit = (name: string) => {
    if (readOnly) return;
    const parsed = Number(varEditDraft);
    if (Number.isFinite(parsed)) {
      updateVariable(name, parsed, nodeId);
    }
    setEditingVarName(null);
    setVarEditDraft("");
  };

  const press = async (key: string) => {
    if (readOnly || evaluating) return;
    setWasmError(null);
    if (key === "C") {
      onChange({ expr: "", result: "0", lastError: undefined });
      return;
    }
    if (key === "⌫") {
      onChange({ expr: expr.slice(0, -1) });
      return;
    }
    if (key === "=") {
      const targetExpr = (expr || persistedResult).trim();
      if (!targetExpr) return;
      const local = evaluateFormulaLocal(targetExpr, numericVars);
      if (local.ok) {
        const entry = `${targetExpr} = ${local.formatted}`;
        onChange({
          expr: targetExpr,
          result: local.formatted,
          lastError: undefined,
          history: [entry, ...history].slice(0, 6),
        });
        return;
      }

      // Optional WASM fallback when expression has no missing board variables
      if (evaluateExpression && local.missingVars.length === 0 && local.errorCode !== "DIV_BY_ZERO") {
        setEvaluating(true);
        try {
          const res = await evaluateExpression(targetExpr);
          if (res.ok) {
            const entry = `${targetExpr} = ${res.formatted}`;
            onChange({
              expr: targetExpr,
              result: res.formatted,
              lastError: undefined,
              history: [entry, ...history].slice(0, 6),
            });
            return;
          }
        } catch {
          // Fall through to structured local diagnostic tip below
        } finally {
          setEvaluating(false);
        }
      }

      setWasmError({
        message: local.errorMessage || "Invalid expression",
        tip: local.tip,
      });
      onChange({ result: local.formatted, lastError: local.diagnostic });
      return;
    }
    onChange({ expr: expr + key });
  };

  const handleSendResult = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (readOnly) return;
    const rect = e.currentTarget.getBoundingClientRect();
    openSendViaArrow(
      {
        nodeId,
        nodeType: "miniapp",
        kind: "number",
        label: nodeTitle?.trim() || "Calculator Result",
        rawValue: numericResult,
        numericValue: numericResult,
        suggestedVarName: sanitizeVariableName(nodeTitle?.trim() || "calc_result"),
      },
      { x: rect.right, y: rect.top }
    );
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
      {/* Incoming Board Variable Chips */}
      {variableEntries.length > 0 && (
        <div
          data-wheel-trap="true"
          className="flex flex-wrap items-center gap-1 pb-1.5 border-b shrink-0"
          style={{ borderColor: "var(--vc-border)" }}
        >
          <span
            className="inline-flex items-center gap-0.5 text-[9px] font-semibold uppercase tracking-wide mr-0.5"
            style={{ color: "var(--vc-text-muted)" }}
          >
            <Variable className="w-2.5 h-2.5" aria-hidden="true" />
            Vars
          </span>
          {variableEntries.map(([name, entry]) => {
            const isEditing = editingVarName === name;
            if (isEditing && !readOnly) {
              return (
                <div
                  key={name}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-mono"
                  style={{
                    borderColor: "var(--vc-accent)",
                    backgroundColor: "var(--vc-surface-elevated)",
                  }}
                >
                  <span style={{ color: "var(--vc-accent)" }}>{name}=</span>
                  <input
                    type="number"
                    step="any"
                    aria-label={`Edit variable ${name}`}
                    value={varEditDraft}
                    onChange={(e) => setVarEditDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitVarEdit(name);
                      if (e.key === "Escape") {
                        setEditingVarName(null);
                        setVarEditDraft("");
                      }
                    }}
                    className="w-14 bg-transparent outline-none text-[10px] font-mono"
                    style={{ color: "var(--vc-text)" }}
                  />
                  <button
                    type="button"
                    aria-label={`Save variable ${name}`}
                    onClick={() => commitVarEdit(name)}
                    style={{ color: "var(--vc-success)" }}
                  >
                    <Check className="w-2.5 h-2.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Cancel editing ${name}`}
                    onClick={() => {
                      setEditingVarName(null);
                      setVarEditDraft("");
                    }}
                    style={{ color: "var(--vc-text-muted)" }}
                  >
                    <X className="w-2.5 h-2.5" aria-hidden="true" />
                  </button>
                </div>
              );
            }

            return (
              <div
                key={name}
                className="inline-flex items-center rounded-md border text-[10px] font-mono overflow-hidden"
                style={{
                  borderColor: "color-mix(in srgb, var(--vc-accent) 40%, transparent)",
                  backgroundColor: "color-mix(in srgb, var(--vc-accent) 12%, transparent)",
                }}
              >
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => insertVariable(name)}
                  title={`Insert ${name} into expression`}
                  className="px-1.5 py-0.5 hover:opacity-80 disabled:opacity-70"
                  style={{ color: "var(--vc-text)" }}
                >
                  <span style={{ color: "var(--vc-accent)" }}>{name}</span> ={" "}
                  {formatNumberCompact(entry.value)}
                </button>
                {!readOnly && (
                  <button
                    type="button"
                    aria-label={`Edit board variable ${name}`}
                    title={`Edit ${name} (syncs two-way)`}
                    onClick={() => {
                      setEditingVarName(name);
                      setVarEditDraft(String(entry.value));
                    }}
                    className="px-1 py-0.5 border-l hover:opacity-100 opacity-70"
                    style={{
                      borderColor: "color-mix(in srgb, var(--vc-accent) 30%, transparent)",
                      color: "var(--vc-accent)",
                    }}
                  >
                    <Pencil className="w-2.5 h-2.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Readout + Inline Send via Arrow */}
      <div
        className="rounded-xl border px-3 py-1.5 shrink-0"
        style={{
          backgroundColor: "var(--vc-surface-elevated)",
          borderColor: activeError ? "var(--vc-danger)" : "var(--vc-border)",
        }}
      >
        <input
          type="text"
          value={expr}
          readOnly={readOnly}
          disabled={readOnly}
          aria-label="Calculator expression"
          onChange={(e) => {
            setWasmError(null);
            onChange({ expr: e.target.value });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") void press("=");
          }}
          placeholder="0 or seats * hourly_rate"
          className="w-full bg-transparent text-right text-xs font-mono outline-none disabled:opacity-60"
          style={{ color: "var(--vc-text-muted)" }}
        />
        <div className="flex items-center justify-between gap-2 mt-0.5">
          {!readOnly ? (
            <button
              type="button"
              onClick={handleSendResult}
              aria-label="Send calculator result via arrow"
              title="Send result via Arrow"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold shrink-0 transition-opacity hover:opacity-90"
              style={{
                backgroundColor: "var(--vc-accent)",
                color: "var(--vc-accent-contrast)",
              }}
            >
              <Send className="w-2.5 h-2.5" aria-hidden="true" />
              Send
            </button>
          ) : (
            <span />
          )}
          <div
            aria-live="polite"
            className="text-lg font-mono font-bold truncate leading-tight"
            style={{ color: activeError ? "var(--vc-danger)" : "var(--vc-text)" }}
          >
            {displayedResult}
          </div>
        </div>
      </div>

      {/* Inline Error + Tip Callout */}
      {activeError && (
        <div
          role="alert"
          className="rounded-lg border px-2 py-1.5 text-[10px] space-y-0.5 shrink-0"
          style={{
            borderColor: "color-mix(in srgb, var(--vc-danger) 50%, transparent)",
            backgroundColor: "color-mix(in srgb, var(--vc-danger) 12%, transparent)",
            color: "var(--vc-text)",
          }}
        >
          <div className="flex items-center gap-1 font-semibold" style={{ color: "var(--vc-danger)" }}>
            <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span className="leading-tight">{activeError.message}</span>
          </div>
          {activeError.tip && (
            <p className="leading-snug pl-4" style={{ color: "var(--vc-text-muted)" }}>
              <strong style={{ color: "var(--vc-text)" }}>Tip:</strong> {activeError.tip}
            </p>
          )}
        </div>
      )}

      {/* Keypad */}
      <div className="grid grid-cols-4 auto-rows-[minmax(36px,auto)] gap-1.5 min-h-[210px] shrink-0">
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
              className={`min-h-[36px] py-1 rounded-lg text-[13px] font-mono font-semibold transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center ${
                isEq
                  ? "bg-[var(--vc-accent)] hover:opacity-90 text-[var(--vc-accent-contrast)]"
                  : isOp
                    ? "bg-[var(--vc-surface-hover)] hover:opacity-90 text-[var(--vc-accent)] border border-[var(--vc-border-strong)]"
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
          className="pt-1 border-t space-y-0.5 max-h-12 overflow-y-auto overscroll-contain shrink-0"
          style={{ borderColor: "var(--vc-border)" }}
        >
          {history.slice(0, 3).map((h, i) => (
            <div
              key={i}
              className="text-[10px] font-mono truncate text-right"
              style={{ color: "var(--vc-text-muted)" }}
            >
              {h}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ==================== 2. PARAMETER SLIDER / SCENARIO CONFIGURATOR ==================== */
function SliderConfiguratorApp({
  nodeId,
  state,
  onChange,
  readOnly,
}: {
  nodeId: string;
  state: Record<string, unknown>;
  onChange: (p: Record<string, unknown>) => void;
  readOnly: boolean;
}) {
  const { variables, updateVariable, openSendViaArrow } = useTransfer();
  const [configParamId, setConfigParamId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draftLabel, setDraftLabel] = useState("");
  const [draftMin, setDraftMin] = useState("0");
  const [draftMax, setDraftMax] = useState("100");
  const [draftStep, setDraftStep] = useState("1");
  const [draftUnit, setDraftUnit] = useState("");
  const [draftKind, setDraftKind] = useState<"slider" | "toggle">("slider");

  const rawParams = Array.isArray(state.params) ? (state.params as SliderParam[]) : [];
  const params = rawParams.length > 0 ? rawParams : DEFAULT_SLIDER_PARAMS;

  const commitParams = (nextParams: SliderParam[]) => {
    onChange({ params: nextParams });
  };

  const updateParamValue = (param: SliderParam, rawNext: number) => {
    if (readOnly || !Number.isFinite(rawNext)) return;
    const nextVal = param.kind === "toggle" ? (rawNext !== 0 ? 1 : 0) : rawNext;
    const nextParams = params.map((p) => (p.id === param.id ? { ...p, value: nextVal } : p));
    commitParams(nextParams);
    updateVariable(param.name, nextVal, nodeId);
  };

  const updateParamMeta = (paramId: string, patch: Partial<SliderParam>) => {
    if (readOnly) return;
    const nextParams = params.map((p) => {
      if (p.id !== paramId) return p;
      const sanitizedName = patch.name !== undefined ? sanitizeVariableName(patch.name) : p.name;
      return { ...p, ...patch, name: sanitizedName };
    });
    commitParams(nextParams);
  };

  const removeParam = (paramId: string) => {
    if (readOnly) return;
    const nextParams = params.filter((p) => p.id !== paramId);
    if (configParamId === paramId) setConfigParamId(null);
    commitParams(nextParams);
  };

  const addParam = () => {
    if (readOnly) return;
    const label = draftLabel.trim() || `Param ${params.length + 1}`;
    const name = sanitizeVariableName(label);
    const min = draftKind === "toggle" ? 0 : Number(draftMin) || 0;
    const maxRaw = draftKind === "toggle" ? 1 : Number(draftMax);
    const max = Number.isFinite(maxRaw) && maxRaw > min ? maxRaw : min + 100;
    const stepRaw = draftKind === "toggle" ? 1 : Number(draftStep);
    const step = Number.isFinite(stepRaw) && stepRaw > 0 ? stepRaw : 1;
    const initialVal = draftKind === "toggle" ? 0 : min;
    const newParam: SliderParam = {
      id: makeParamId(),
      name,
      label,
      value: initialVal,
      min,
      max,
      step,
      unit: draftUnit.trim() || undefined,
      kind: draftKind,
    };
    commitParams([...params, newParam]);
    updateVariable(newParam.name, newParam.value, nodeId);
    setDraftLabel("");
    setDraftUnit("");
    setAdding(false);
  };

  const handleSendParam = (
    e: React.MouseEvent<HTMLButtonElement>,
    param: SliderParam,
    displayValue: number
  ) => {
    e.stopPropagation();
    if (readOnly) return;
    const rect = e.currentTarget.getBoundingClientRect();
    openSendViaArrow(
      {
        nodeId,
        nodeType: "miniapp",
        kind: "variable",
        label: param.label || param.name,
        rawValue: displayValue,
        numericValue: displayValue,
        itemId: param.id,
        suggestedVarName: param.name,
      },
      { x: rect.right, y: rect.top }
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-[10px] font-semibold uppercase tracking-wide"
          style={{ color: "var(--vc-text-muted)" }}
        >
          Scenario Parameters
        </span>
        {!readOnly && (
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium border"
            style={{
              borderColor: adding
                ? "var(--vc-accent)"
                : "var(--vc-border)",
              backgroundColor: adding
                ? "color-mix(in srgb, var(--vc-accent) 16%, transparent)"
                : "var(--vc-surface-elevated)",
              color: adding ? "var(--vc-accent)" : "var(--vc-text)",
            }}
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            Add Param
          </button>
        )}
      </div>

      {/* Add Parameter Form */}
      {adding && !readOnly && (
        <div
          className="p-2 rounded-xl border space-y-1.5 text-[10px]"
          style={{
            borderColor: "var(--vc-border-strong)",
            backgroundColor: "var(--vc-surface-elevated)",
          }}
        >
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="text"
              placeholder="Label (e.g. Tax Rate)"
              value={draftLabel}
              onChange={(e) => setDraftLabel(e.target.value)}
              className="px-1.5 py-1 rounded border outline-none"
              style={{
                backgroundColor: "var(--vc-surface)",
                borderColor: "var(--vc-border)",
                color: "var(--vc-text)",
              }}
            />
            <select
              value={draftKind}
              onChange={(e) => setDraftKind(e.target.value as "slider" | "toggle")}
              className="px-1 py-1 rounded border outline-none"
              style={{
                backgroundColor: "var(--vc-surface)",
                borderColor: "var(--vc-border)",
                color: "var(--vc-text)",
              }}
            >
              <option value="slider">Slider</option>
              <option value="toggle">Toggle (0 / 1)</option>
            </select>
          </div>
          {draftKind === "slider" && (
            <div className="grid grid-cols-4 gap-1">
              <input
                type="number"
                step="any"
                placeholder="Min"
                value={draftMin}
                onChange={(e) => setDraftMin(e.target.value)}
                className="px-1.5 py-1 rounded border font-mono outline-none"
                style={{
                  backgroundColor: "var(--vc-surface)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text)",
                }}
              />
              <input
                type="number"
                step="any"
                placeholder="Max"
                value={draftMax}
                onChange={(e) => setDraftMax(e.target.value)}
                className="px-1.5 py-1 rounded border font-mono outline-none"
                style={{
                  backgroundColor: "var(--vc-surface)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text)",
                }}
              />
              <input
                type="number"
                step="any"
                placeholder="Step"
                value={draftStep}
                onChange={(e) => setDraftStep(e.target.value)}
                className="px-1.5 py-1 rounded border font-mono outline-none"
                style={{
                  backgroundColor: "var(--vc-surface)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text)",
                }}
              />
              <input
                type="text"
                placeholder="Unit"
                value={draftUnit}
                onChange={(e) => setDraftUnit(e.target.value)}
                className="px-1.5 py-1 rounded border outline-none"
                style={{
                  backgroundColor: "var(--vc-surface)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text)",
                }}
              />
            </div>
          )}
          <div className="flex justify-end gap-1">
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="px-2 py-0.5 rounded border"
              style={{ borderColor: "var(--vc-border)", color: "var(--vc-text-muted)" }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={addParam}
              className="px-2 py-0.5 rounded font-semibold"
              style={{
                backgroundColor: "var(--vc-accent)",
                color: "var(--vc-accent-contrast)",
              }}
            >
              Create
            </button>
          </div>
        </div>
      )}

      {/* Parameter Rows */}
      <div className="space-y-2">
        {params.map((param) => {
          const boundVar = variables[param.name];
          const isExternallySynced = Boolean(boundVar && Number.isFinite(boundVar.value));
          const displayValue = isExternallySynced ? boundVar!.value : param.value;
          const clampedSliderVal = Math.min(param.max, Math.max(param.min, displayValue));
          const isToggle = param.kind === "toggle";
          const isConfigOpen = configParamId === param.id;

          return (
            <div
              key={param.id}
              className="p-2 rounded-xl border space-y-1.5"
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
                borderColor: isExternallySynced
                  ? "color-mix(in srgb, var(--vc-accent) 40%, var(--vc-border))"
                  : "var(--vc-border)",
              }}
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="text-[11px] font-semibold truncate"
                    style={{ color: "var(--vc-text)" }}
                  >
                    {param.label}
                  </span>
                  <span
                    className="text-[9px] font-mono px-1 rounded border truncate"
                    style={{
                      borderColor: isExternallySynced
                        ? "color-mix(in srgb, var(--vc-success) 45%, transparent)"
                        : "var(--vc-border)",
                      color: isExternallySynced ? "var(--vc-success)" : "var(--vc-text-muted)",
                    }}
                    title={isExternallySynced ? "Synced with board variable" : "Parameter identifier"}
                  >
                    {`{{${param.name}}}`}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {!readOnly && (
                    <>
                      <button
                        type="button"
                        aria-label={`Send ${param.name} via arrow`}
                        title="Send variable via Arrow"
                        onClick={(e) => handleSendParam(e, param, displayValue)}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold transition-opacity hover:opacity-90"
                        style={{
                          backgroundColor: "var(--vc-accent)",
                          color: "var(--vc-accent-contrast)",
                        }}
                      >
                        <Send className="w-2.5 h-2.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Configure ${param.label}`}
                        onClick={() => setConfigParamId(isConfigOpen ? null : param.id)}
                        className="p-0.5 rounded opacity-70 hover:opacity-100"
                        style={{ color: "var(--vc-text-muted)" }}
                      >
                        <Settings2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${param.label}`}
                        onClick={() => removeParam(param.id)}
                        className="p-0.5 rounded opacity-60 hover:opacity-100"
                        style={{ color: "var(--vc-danger)" }}
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {isToggle ? (
                <div className="flex items-center justify-between">
                  <span className="text-[10px]" style={{ color: "var(--vc-text-muted)" }}>
                    {displayValue !== 0 ? "Enabled (1)" : "Disabled (0)"}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={displayValue !== 0}
                    aria-label={param.label}
                    disabled={readOnly}
                    onClick={() => updateParamValue(param, displayValue !== 0 ? 0 : 1)}
                    className="relative w-10 h-5 rounded-full transition-colors disabled:opacity-50"
                    style={{
                      backgroundColor:
                        displayValue !== 0 ? "var(--vc-success)" : "var(--vc-border-strong)",
                    }}
                  >
                    <span
                      className="block w-4 h-4 rounded-full transition-transform"
                      style={{
                        backgroundColor: "var(--vc-surface)",
                        transform:
                          displayValue !== 0 ? "translateX(22px)" : "translateX(2px)",
                      }}
                    />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={param.min}
                    max={param.max}
                    step={param.step}
                    value={clampedSliderVal}
                    disabled={readOnly}
                    aria-label={`${param.label} slider`}
                    onChange={(e) => {
                      const parsed = Number(e.target.value);
                      if (Number.isFinite(parsed)) updateParamValue(param, parsed);
                    }}
                    className="flex-1 h-1.5 rounded-full accent-sky-500 cursor-pointer disabled:cursor-default"
                  />
                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      type="number"
                      step={param.step}
                      value={displayValue}
                      disabled={readOnly}
                      aria-label={`${param.label} value`}
                      onChange={(e) => {
                        const parsed = Number(e.target.value);
                        if (Number.isFinite(parsed)) updateParamValue(param, parsed);
                      }}
                      className="w-16 px-1.5 py-0.5 rounded border text-right text-[11px] font-mono outline-none disabled:opacity-60"
                      style={{
                        backgroundColor: "var(--vc-surface)",
                        borderColor: "var(--vc-border)",
                        color: "var(--vc-text)",
                      }}
                    />
                    {param.unit && (
                      <span
                        className="px-1.5 py-0.5 rounded-full text-[9px] font-mono border"
                        style={{
                          backgroundColor: "var(--vc-surface)",
                          borderColor: "var(--vc-border)",
                          color: "var(--vc-text-muted)",
                        }}
                      >
                        {param.unit}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {isConfigOpen && !readOnly && (
                <div
                  className="grid grid-cols-4 gap-1 pt-1.5 border-t text-[9px]"
                  style={{ borderColor: "var(--vc-border)" }}
                >
                  <label className="flex flex-col gap-0.5">
                    <span style={{ color: "var(--vc-text-muted)" }}>Min</span>
                    <input
                      type="number"
                      step="any"
                      value={param.min}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) updateParamMeta(param.id, { min: val });
                      }}
                      className="px-1 py-0.5 rounded border font-mono outline-none"
                      style={{
                        backgroundColor: "var(--vc-surface)",
                        borderColor: "var(--vc-border)",
                        color: "var(--vc-text)",
                      }}
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span style={{ color: "var(--vc-text-muted)" }}>Max</span>
                    <input
                      type="number"
                      step="any"
                      value={param.max}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) updateParamMeta(param.id, { max: val });
                      }}
                      className="px-1 py-0.5 rounded border font-mono outline-none"
                      style={{
                        backgroundColor: "var(--vc-surface)",
                        borderColor: "var(--vc-border)",
                        color: "var(--vc-text)",
                      }}
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span style={{ color: "var(--vc-text-muted)" }}>Step</span>
                    <input
                      type="number"
                      step="any"
                      value={param.step}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val) && val > 0) updateParamMeta(param.id, { step: val });
                      }}
                      className="px-1 py-0.5 rounded border font-mono outline-none"
                      style={{
                        backgroundColor: "var(--vc-surface)",
                        borderColor: "var(--vc-border)",
                        color: "var(--vc-text)",
                      }}
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span style={{ color: "var(--vc-text-muted)" }}>Unit</span>
                    <input
                      type="text"
                      value={param.unit ?? ""}
                      onChange={(e) => updateParamMeta(param.id, { unit: e.target.value || undefined })}
                      className="px-1 py-0.5 rounded border outline-none"
                      style={{
                        backgroundColor: "var(--vc-surface)",
                        borderColor: "var(--vc-border)",
                        color: "var(--vc-text)",
                      }}
                    />
                  </label>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ==================== 3. FOCUS TIMER MINI-APP ==================== */
function FocusTimerApp({
  nodeId,
  nodeTitle,
  state,
  onChange,
  readOnly,
}: {
  nodeId: string;
  nodeTitle: string;
  state: Record<string, unknown>;
  onChange: (p: Record<string, unknown>) => void;
  readOnly: boolean;
}) {
  const { openSendViaArrow } = useTransfer();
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

  const handleSendDuration = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (readOnly) return;
    const rect = e.currentTarget.getBoundingClientRect();
    openSendViaArrow(
      {
        nodeId,
        nodeType: "miniapp",
        kind: "number",
        label: nodeTitle?.trim() || "Focus Timer (sec)",
        rawValue: durationSec,
        numericValue: durationSec,
        suggestedVarName: sanitizeVariableName(nodeTitle?.trim() || "timer_sec"),
      },
      { x: rect.right, y: rect.top }
    );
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
        {!readOnly && (
          <button
            type="button"
            aria-label="Send timer duration via arrow"
            title="Send duration (sec) via Arrow"
            onClick={handleSendDuration}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-[11px] font-semibold transition-opacity hover:opacity-90"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
      <span className="text-[11px] text-[var(--vc-text-muted)]">Sessions completed: {sessions}</span>
    </div>
  );
}

/* ==================== 4. UNIT CONVERTER MINI-APP ==================== */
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

/* ==================== 5. HABIT / GOAL COUNTER MINI-APP ==================== */
function CounterApp({
  nodeId,
  nodeTitle,
  state,
  onChange,
  readOnly,
}: {
  nodeId: string;
  nodeTitle: string;
  state: Record<string, unknown>;
  onChange: (p: Record<string, unknown>) => void;
  readOnly: boolean;
}) {
  const { openSendViaArrow } = useTransfer();
  const count = typeof state.count === "number" ? state.count : 0;
  const target = typeof state.target === "number" ? state.target : 10;
  const pct = Math.min(100, Math.round((count / Math.max(1, target)) * 100));

  const handleSendCount = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (readOnly) return;
    const rect = e.currentTarget.getBoundingClientRect();
    openSendViaArrow(
      {
        nodeId,
        nodeType: "miniapp",
        kind: "number",
        label: nodeTitle?.trim() || "Counter",
        rawValue: count,
        numericValue: count,
        suggestedVarName: sanitizeVariableName(nodeTitle?.trim() || "counter"),
      },
      { x: rect.right, y: rect.top }
    );
  };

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
        {!readOnly && (
          <button
            type="button"
            aria-label="Send counter value via arrow"
            title="Send count via Arrow"
            onClick={handleSendCount}
            className="inline-flex items-center justify-center px-2.5 h-10 rounded-xl text-xs font-semibold transition-opacity hover:opacity-90"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
