"use client";

import type React from "react";
import { useId, useMemo, useState } from "react";
import type { ChartKind, ChartNodeData, ChartSeriesPoint } from "@velocanvas/sync";
import {
  Activity,
  BarChart3,
  Gauge,
  LineChart,
  PieChart,
  Plus,
  Send,
  SlidersHorizontal,
  Trash2,
  TrendingDown,
  TrendingUp,
  Variable,
  X,
} from "lucide-react";
import {
  formatCurrencyEUR,
  formatNumberCompact,
  formatNumberDisplay,
  sanitizeVariableName,
} from "../dataflow/errors";
import { useTransfer } from "../components/dataflow/TransferContext";

export interface ChartNodeProps {
  node: ChartNodeData;
  onPatch: (patch: Partial<ChartNodeData>) => void;
  readOnly?: boolean;
}

const CHART_TABS: Array<{
  id: ChartKind;
  label: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}> = [
  { id: "bar", label: "Bar", icon: BarChart3 },
  { id: "line", label: "Line", icon: LineChart },
  { id: "donut", label: "Donut", icon: PieChart },
  { id: "progress", label: "Progress", icon: Gauge },
  { id: "kpi", label: "KPI", icon: Activity },
];

const SERIES_PALETTE = [
  "var(--vc-accent)",
  "var(--vc-success)",
  "var(--vc-warning)",
  "color-mix(in srgb, var(--vc-accent) 65%, var(--vc-success))",
  "var(--vc-danger)",
  "color-mix(in srgb, var(--vc-warning) 60%, var(--vc-danger))",
];

function makePointId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `pt-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `pt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function formatMetric(value: number, unit?: string): string {
  const trimmed = unit?.trim() ?? "";
  if (trimmed === "€" || trimmed.toUpperCase() === "EUR") {
    return formatCurrencyEUR(value);
  }
  const num = formatNumberDisplay(value);
  if (!trimmed) return num;
  if (trimmed === "%" || trimmed === "px" || trimmed === "ms" || trimmed === "h" || trimmed === "m") {
    return `${num}${trimmed}`;
  }
  if (trimmed.length === 1 && "$£¥".includes(trimmed)) {
    return `${trimmed}${num}`;
  }
  return `${num} ${trimmed}`;
}

interface ResolvedPoint extends ChartSeriesPoint {
  liveValue: number;
  isBound: boolean;
  swatch: string;
}

/**
 * Zero-dependency responsive SVG chart card supporting Bar, Line, Donut, Progress, and KPI
 * views with live board variable binding, target delta pill, inline data editor, and Send via Arrow.
 */
export function ChartNode({ node, onPatch, readOnly = false }: ChartNodeProps) {
  const { variables, updateVariable, openSendViaArrow } = useTransfer();
  const [editing, setEditing] = useState(false);

  const variableNames = useMemo(() => Object.keys(variables).sort(), [variables]);

  const resolvedSeries = useMemo<ResolvedPoint[]>(() => {
    const raw = node.series ?? [];
    return raw.map((pt, idx) => {
      const boundEntry = pt.variableName ? variables[pt.variableName] : undefined;
      const isBound = Boolean(
        pt.variableName && boundEntry && Number.isFinite(boundEntry.value)
      );
      const liveValue = isBound
        ? boundEntry!.value
        : Number.isFinite(pt.value)
          ? pt.value
          : 0;
      const swatch = pt.color || SERIES_PALETTE[idx % SERIES_PALETTE.length]!;
      return {
        ...pt,
        liveValue,
        isBound,
        swatch,
      };
    });
  }, [node.series, variables]);

  const primaryValue = useMemo(() => {
    if (resolvedSeries.length === 0) return 0;
    if (node.chartKind === "kpi" || node.chartKind === "progress") {
      return resolvedSeries[0]!.liveValue;
    }
    return resolvedSeries.reduce((sum, pt) => sum + pt.liveValue, 0);
  }, [resolvedSeries, node.chartKind]);

  const targetDelta = useMemo(() => {
    if (typeof node.targetValue !== "number" || !Number.isFinite(node.targetValue)) {
      return null;
    }
    const target = node.targetValue;
    if (Math.abs(target) < 1e-12) {
      return {
        pct: 0,
        label: primaryValue === 0 ? "On target" : `${formatMetric(primaryValue, node.unit)} vs 0`,
        positive: primaryValue >= 0,
      };
    }
    const pct = Math.round(((primaryValue - target) / Math.abs(target)) * 100);
    const sign = pct > 0 ? "+" : "";
    return {
      pct,
      label: `${sign}${pct}% vs target`,
      positive: pct >= 0,
    };
  }, [node.targetValue, node.unit, primaryValue]);

  const switchChartKind = (chartKind: ChartKind) => {
    if (readOnly) return;
    onPatch({ chartKind });
  };

  const updatePoint = (id: string, patch: Partial<ChartSeriesPoint>) => {
    if (readOnly) return;
    const nextSeries = (node.series ?? []).map((pt) => {
      if (pt.id !== id) return pt;
      const merged = { ...pt, ...patch };
      if (
        typeof patch.value === "number" &&
        Number.isFinite(patch.value) &&
        merged.variableName
      ) {
        updateVariable(merged.variableName, patch.value, node.id);
      }
      return merged;
    });
    onPatch({ series: nextSeries });
  };

  const addPoint = () => {
    if (readOnly) return;
    const idx = (node.series ?? []).length + 1;
    const nextPoint: ChartSeriesPoint = {
      id: makePointId(),
      label: `Series ${idx}`,
      value: 0,
    };
    onPatch({ series: [...(node.series ?? []), nextPoint] });
  };

  const removePoint = (id: string) => {
    if (readOnly) return;
    onPatch({ series: (node.series ?? []).filter((pt) => pt.id !== id) });
  };

  const handleSendChartValue = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (readOnly) return;
    const rect = e.currentTarget.getBoundingClientRect();
    openSendViaArrow(
      {
        nodeId: node.id,
        nodeType: "chart",
        kind: "number",
        label: node.title?.trim() || "Chart Value",
        rawValue: primaryValue,
        numericValue: primaryValue,
        suggestedVarName: sanitizeVariableName(node.title?.trim() || "chart_value"),
      },
      { x: rect.right, y: rect.top }
    );
  };

  const svgTransition: React.CSSProperties = {
    transition: "all var(--vc-motion-duration-slow) var(--vc-motion-ease-standard)",
  };

  return (
    <div
      className="flex flex-col h-full min-h-0"
      style={{
        backgroundColor: "var(--vc-surface)",
        color: "var(--vc-text)",
      }}
    >
      {/* Header Switcher + Controls */}
      <div
        data-wheel-trap="true"
        className="flex items-center justify-between gap-1.5 px-2 py-1.5 border-b overflow-x-auto overscroll-contain shrink-0"
        style={{
          borderColor: "var(--vc-border)",
          backgroundColor: "var(--vc-surface-elevated)",
        }}
      >
        <div
          role="tablist"
          aria-label="Chart visualization type"
          className="flex items-center gap-0.5 shrink-0"
        >
          {CHART_TABS.map(({ id, label, icon: Icon }) => {
            const active = node.chartKind === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`${label} chart`}
                disabled={readOnly && !active}
                onClick={() => switchChartKind(id)}
                className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[10px] font-medium transition-colors border"
                style={{
                  borderColor: active
                    ? "color-mix(in srgb, var(--vc-accent) 45%, transparent)"
                    : "transparent",
                  backgroundColor: active
                    ? "color-mix(in srgb, var(--vc-accent) 16%, transparent)"
                    : "transparent",
                  color: active ? "var(--vc-accent)" : "var(--vc-text-muted)",
                }}
              >
                <Icon className="w-3 h-3" aria-hidden={true} />
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!readOnly && (
            <>
              <button
                type="button"
                aria-expanded={editing}
                onClick={() => setEditing((v) => !v)}
                className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[10px] font-medium border transition-colors"
                style={{
                  borderColor: editing ? "var(--vc-accent)" : "var(--vc-border)",
                  backgroundColor: editing
                    ? "color-mix(in srgb, var(--vc-accent) 16%, transparent)"
                    : "var(--vc-surface)",
                  color: editing ? "var(--vc-accent)" : "var(--vc-text)",
                }}
              >
                <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                {editing ? "Done" : "Edit Data"}
              </button>
              <button
                type="button"
                aria-label="Send chart value via arrow"
                title="Send value via Arrow"
                onClick={handleSendChartValue}
                className="inline-flex items-center gap-1 px-1.5 py-1 rounded-md text-[10px] font-semibold transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: "var(--vc-accent)",
                  color: "var(--vc-accent-contrast)",
                }}
              >
                <Send className="w-2.5 h-2.5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Chart Body */}
      <div
        data-wheel-trap="true"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 flex flex-col gap-2"
      >
        {/* Top Summary Row (Subtitle + Target Delta Pill) */}
        {(node.subtitle || targetDelta) && node.chartKind !== "kpi" && (
          <div className="flex items-center justify-between gap-2 shrink-0">
            <span className="text-[11px] truncate" style={{ color: "var(--vc-text-muted)" }}>
              {node.subtitle || `Total: ${formatMetric(primaryValue, node.unit)}`}
            </span>
            {targetDelta && <DeltaPill delta={targetDelta} />}
          </div>
        )}

        {/* Active SVG Chart */}
        <div className="flex-1 min-h-[120px] flex items-center justify-center">
          {resolvedSeries.length === 0 ? (
            <div className="text-center text-xs py-6" style={{ color: "var(--vc-text-muted)" }}>
              No data points yet.
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(true);
                    addPoint();
                  }}
                  className="ml-2 underline font-medium"
                  style={{ color: "var(--vc-accent)" }}
                >
                  Add point
                </button>
              )}
            </div>
          ) : node.chartKind === "bar" ? (
            <BarChartSvg
              points={resolvedSeries}
              unit={node.unit}
              targetValue={node.targetValue}
              transition={svgTransition}
            />
          ) : node.chartKind === "line" ? (
            <LineChartSvg
              points={resolvedSeries}
              unit={node.unit}
              targetValue={node.targetValue}
              transition={svgTransition}
            />
          ) : node.chartKind === "donut" ? (
            <DonutChartSvg
              points={resolvedSeries}
              unit={node.unit}
              total={primaryValue}
              transition={svgTransition}
            />
          ) : node.chartKind === "progress" ? (
            <ProgressChartView
              points={resolvedSeries}
              unit={node.unit}
              targetValue={node.targetValue}
              transition={svgTransition}
            />
          ) : (
            <KpiChartView
              points={resolvedSeries}
              primaryValue={primaryValue}
              targetValue={node.targetValue}
              unit={node.unit}
              subtitle={node.subtitle}
              delta={targetDelta}
              transition={svgTransition}
            />
          )}
        </div>

        {/* Toggleable Edit Data Panel */}
        {editing && !readOnly && (
          <div
            data-wheel-trap="true"
            className="mt-1 p-2.5 rounded-xl border space-y-2 text-[11px] overscroll-contain shrink-0"
            style={{
              borderColor: "var(--vc-border-strong)",
              backgroundColor: "var(--vc-surface-elevated)",
            }}
          >
            <div className="flex items-center justify-between">
              <span
                className="text-[10px] font-semibold uppercase tracking-wide"
                style={{ color: "var(--vc-accent)" }}
              >
                Edit Data
              </span>
              <button
                type="button"
                aria-label="Close data editor"
                onClick={() => setEditing(false)}
                className="p-0.5 rounded"
                style={{ color: "var(--vc-text-muted)" }}
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <label className="flex flex-col gap-0.5">
                <span className="text-[9px] uppercase" style={{ color: "var(--vc-text-muted)" }}>
                  Unit
                </span>
                <input
                  type="text"
                  maxLength={8}
                  placeholder="€, %"
                  value={node.unit ?? ""}
                  onChange={(e) => onPatch({ unit: e.target.value })}
                  className="px-1.5 py-1 rounded border text-[11px] outline-none"
                  style={{
                    backgroundColor: "var(--vc-surface)",
                    borderColor: "var(--vc-border)",
                    color: "var(--vc-text)",
                  }}
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[9px] uppercase" style={{ color: "var(--vc-text-muted)" }}>
                  Target
                </span>
                <input
                  type="number"
                  step="any"
                  placeholder="None"
                  value={
                    typeof node.targetValue === "number" && Number.isFinite(node.targetValue)
                      ? node.targetValue
                      : ""
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "") {
                      onPatch({ targetValue: undefined });
                      return;
                    }
                    const parsed = Number(val);
                    if (Number.isFinite(parsed)) {
                      onPatch({ targetValue: parsed });
                    }
                  }}
                  className="px-1.5 py-1 rounded border text-[11px] font-mono outline-none"
                  style={{
                    backgroundColor: "var(--vc-surface)",
                    borderColor: "var(--vc-border)",
                    color: "var(--vc-text)",
                  }}
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[9px] uppercase" style={{ color: "var(--vc-text-muted)" }}>
                  Subtitle
                </span>
                <input
                  type="text"
                  placeholder="Q4 MRR"
                  value={node.subtitle ?? ""}
                  onChange={(e) => onPatch({ subtitle: e.target.value })}
                  className="px-1.5 py-1 rounded border text-[11px] outline-none"
                  style={{
                    backgroundColor: "var(--vc-surface)",
                    borderColor: "var(--vc-border)",
                    color: "var(--vc-text)",
                  }}
                />
              </label>
            </div>

            <div className="space-y-1.5 max-h-40 overflow-y-auto overscroll-contain pr-0.5">
              {resolvedSeries.map((pt) => (
                <div
                  key={pt.id}
                  className="grid grid-cols-[1fr_72px_1fr_auto] items-center gap-1"
                >
                  <input
                    type="text"
                    aria-label={`Label for ${pt.label}`}
                    value={pt.label}
                    onChange={(e) => updatePoint(pt.id, { label: e.target.value })}
                    className="min-w-0 px-1.5 py-1 rounded border text-[10px] outline-none"
                    style={{
                      backgroundColor: "var(--vc-surface)",
                      borderColor: "var(--vc-border)",
                      color: "var(--vc-text)",
                    }}
                  />
                  <input
                    type="number"
                    step="any"
                    aria-label={`Value for ${pt.label}`}
                    value={pt.liveValue}
                    onChange={(e) => {
                      const parsed = Number(e.target.value);
                      if (Number.isFinite(parsed)) {
                        updatePoint(pt.id, { value: parsed });
                      }
                    }}
                    className="w-full px-1.5 py-1 rounded border text-[10px] font-mono text-right outline-none"
                    style={{
                      backgroundColor: "var(--vc-surface)",
                      borderColor: pt.isBound ? "var(--vc-accent)" : "var(--vc-border)",
                      color: pt.isBound ? "var(--vc-accent)" : "var(--vc-text)",
                    }}
                  />
                  <select
                    aria-label={`Bind variable for ${pt.label}`}
                    value={pt.variableName ?? ""}
                    onChange={(e) => {
                      const nextVar = e.target.value || undefined;
                      const boundVal = nextVar ? variables[nextVar]?.value : undefined;
                      updatePoint(pt.id, {
                        variableName: nextVar,
                        ...(typeof boundVal === "number" && Number.isFinite(boundVal)
                          ? { value: boundVal }
                          : {}),
                      });
                    }}
                    className="min-w-0 px-1 py-1 rounded border text-[10px] font-mono outline-none"
                    style={{
                      backgroundColor: "var(--vc-surface)",
                      borderColor: "var(--vc-border)",
                      color: pt.variableName ? "var(--vc-accent)" : "var(--vc-text-muted)",
                    }}
                  >
                    <option value="">Manual</option>
                    {pt.variableName && !variableNames.includes(pt.variableName) && (
                      <option value={pt.variableName}>{`{{${pt.variableName}}}`}</option>
                    )}
                    {variableNames.map((name) => (
                      <option key={name} value={name}>
                        {`{{${name}}}`} ({formatNumberCompact(variables[name]?.value ?? 0)})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label={`Remove point ${pt.label}`}
                    onClick={() => removePoint(pt.id)}
                    className="p-1 rounded hover:opacity-80"
                    style={{ color: "var(--vc-danger)" }}
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addPoint}
              className="w-full inline-flex items-center justify-center gap-1 py-1 rounded-lg border text-[10px] font-medium transition-opacity hover:opacity-90"
              style={{
                borderColor: "var(--vc-border)",
                backgroundColor: "var(--vc-surface)",
                color: "var(--vc-accent)",
              }}
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              Add Point
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ==================== SUB-COMPONENTS ==================== */

function DeltaPill({
  delta,
}: {
  delta: { pct: number; label: string; positive: boolean };
}) {
  const colorVar = delta.positive ? "var(--vc-success)" : "var(--vc-danger)";
  return (
    <span
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-mono font-semibold border shrink-0"
      style={{
        color: colorVar,
        borderColor: `color-mix(in srgb, ${colorVar} 40%, transparent)`,
        backgroundColor: `color-mix(in srgb, ${colorVar} 14%, transparent)`,
      }}
    >
      {delta.positive ? (
        <TrendingUp className="w-2.5 h-2.5" aria-hidden="true" />
      ) : (
        <TrendingDown className="w-2.5 h-2.5" aria-hidden="true" />
      )}
      {delta.label}
    </span>
  );
}

function BarChartSvg({
  points,
  unit,
  targetValue,
  transition,
}: {
  points: ResolvedPoint[];
  unit?: string;
  targetValue?: number;
  transition: React.CSSProperties;
}) {
  const width = 340;
  const height = 160;
  const padTop = 22;
  const padBottom = 26;
  const padLeft = 12;
  const padRight = 12;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxData = Math.max(
    1,
    ...points.map((p) => Math.max(0, p.liveValue)),
    typeof targetValue === "number" && targetValue > 0 ? targetValue : 0
  );
  const gap = 8;
  const barW = Math.max(10, (plotW - gap * (points.length - 1)) / Math.max(1, points.length));
  const targetY =
    typeof targetValue === "number" && targetValue >= 0
      ? padTop + plotH - (targetValue / maxData) * plotH
      : null;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-full max-h-[220px]"
      role="img"
      aria-label="Bar chart"
    >
      {[0.25, 0.5, 0.75, 1].map((t) => {
        const y = padTop + plotH * (1 - t);
        return (
          <line
            key={t}
            x1={padLeft}
            y1={y}
            x2={width - padRight}
            y2={y}
            stroke="var(--vc-border)"
            strokeWidth={0.75}
            strokeDasharray="2 3"
          />
        );
      })}
      <line
        x1={padLeft}
        y1={padTop + plotH}
        x2={width - padRight}
        y2={padTop + plotH}
        stroke="var(--vc-border-strong)"
        strokeWidth={1}
      />

      {points.map((pt, idx) => {
        const clamped = Math.max(0, pt.liveValue);
        const barH = (clamped / maxData) * plotH;
        const x = padLeft + idx * (barW + gap);
        const y = padTop + plotH - barH;
        const shortLabel = pt.label.length > 9 ? `${pt.label.slice(0, 8)}…` : pt.label;

        return (
          <g key={pt.id}>
            <title>
              {pt.label}: {formatMetric(pt.liveValue, unit)}
              {pt.isBound ? ` (live: {{${pt.variableName}}})` : ""}
            </title>
            <rect
              x={x}
              y={y}
              width={barW}
              height={Math.max(2, barH)}
              rx={5}
              fill={pt.swatch}
              fillOpacity={pt.isBound ? 0.96 : 0.85}
              style={transition}
            />
            <text
              x={x + barW / 2}
              y={Math.max(11, y - 5)}
              textAnchor="middle"
              fontSize={9}
              fontFamily="ui-monospace, SFMono-Regular, monospace"
              fontWeight={600}
              fill="var(--vc-text)"
              style={transition}
            >
              {formatNumberCompact(pt.liveValue)}
            </text>
            <text
              x={x + barW / 2}
              y={height - 8}
              textAnchor="middle"
              fontSize={9}
              fill={pt.isBound ? "var(--vc-accent)" : "var(--vc-text-muted)"}
            >
              {shortLabel}
            </text>
          </g>
        );
      })}

      {targetY !== null && (
        <g>
          <line
            x1={padLeft}
            y1={targetY}
            x2={width - padRight}
            y2={targetY}
            stroke="var(--vc-warning)"
            strokeWidth={1.25}
            strokeDasharray="4 3"
            style={transition}
          />
          <text
            x={width - padRight}
            y={Math.max(10, targetY - 3)}
            textAnchor="end"
            fontSize={8.5}
            fontFamily="ui-monospace, SFMono-Regular, monospace"
            fill="var(--vc-warning)"
          >
            Target {formatMetric(targetValue!, unit)}
          </text>
        </g>
      )}
    </svg>
  );
}

function LineChartSvg({
  points,
  unit,
  targetValue,
  transition,
}: {
  points: ResolvedPoint[];
  unit?: string;
  targetValue?: number;
  transition: React.CSSProperties;
}) {
  const width = 340;
  const height = 160;
  const padTop = 22;
  const padBottom = 26;
  const padLeft = 18;
  const padRight = 18;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const vals = points.map((p) => p.liveValue);
  const targetIncluded =
    typeof targetValue === "number" && Number.isFinite(targetValue) ? [targetValue] : [];
  const minV = Math.min(0, ...vals, ...targetIncluded);
  const maxV = Math.max(minV + 1, ...vals, ...targetIncluded);
  const span = Math.max(1e-6, maxV - minV);

  const coords = points.map((pt, idx) => {
    const x =
      points.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (points.length - 1)) * plotW;
    const y = padTop + plotH - ((pt.liveValue - minV) / span) * plotH;
    return { x, y, pt };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");
  const baselineY = padTop + plotH;
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1]!.x.toFixed(1)} ${baselineY.toFixed(1)} L ${coords[0]!.x.toFixed(1)} ${baselineY.toFixed(1)} Z`
      : "";
  const targetY =
    typeof targetValue === "number" && Number.isFinite(targetValue)
      ? padTop + plotH - ((targetValue - minV) / span) * plotH
      : null;

  const rawGradId = useId();
  const gradId = `vc-line-area-${rawGradId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-full max-h-[220px]"
      role="img"
      aria-label="Line chart"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--vc-accent)" stopOpacity={0.32} />
          <stop offset="100%" stopColor="var(--vc-accent)" stopOpacity={0.02} />
        </linearGradient>
      </defs>

      {[0.25, 0.5, 0.75, 1].map((t) => {
        const y = padTop + plotH * (1 - t);
        return (
          <line
            key={t}
            x1={padLeft}
            y1={y}
            x2={width - padRight}
            y2={y}
            stroke="var(--vc-border)"
            strokeWidth={0.75}
            strokeDasharray="2 3"
          />
        );
      })}

      {targetY !== null && (
        <line
          x1={padLeft}
          y1={targetY}
          x2={width - padRight}
          y2={targetY}
          stroke="var(--vc-warning)"
          strokeWidth={1.1}
          strokeDasharray="4 3"
          style={transition}
        />
      )}

      {areaPath && <path d={areaPath} fill={`url(#${gradId})`} style={transition} />}
      {linePath && (
        <path
          d={linePath}
          fill="none"
          stroke="var(--vc-accent)"
          strokeWidth={2.25}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={transition}
        />
      )}

      {coords.map(({ x, y, pt }) => {
        const shortLabel = pt.label.length > 8 ? `${pt.label.slice(0, 7)}…` : pt.label;
        return (
          <g key={pt.id}>
            <title>
              {pt.label}: {formatMetric(pt.liveValue, unit)}
              {pt.isBound ? ` (live: {{${pt.variableName}}})` : ""}
            </title>
            <circle
              cx={x}
              cy={y}
              r={pt.isBound ? 4.5 : 3.5}
              fill="var(--vc-surface)"
              stroke={pt.isBound ? "var(--vc-success)" : "var(--vc-accent)"}
              strokeWidth={2}
              style={transition}
            />
            <text
              x={x}
              y={Math.max(11, y - 8)}
              textAnchor="middle"
              fontSize={9}
              fontFamily="ui-monospace, SFMono-Regular, monospace"
              fontWeight={600}
              fill="var(--vc-text)"
            >
              {formatNumberCompact(pt.liveValue)}
            </text>
            <text
              x={x}
              y={height - 8}
              textAnchor="middle"
              fontSize={9}
              fill={pt.isBound ? "var(--vc-accent)" : "var(--vc-text-muted)"}
            >
              {shortLabel}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function DonutChartSvg({
  points,
  unit,
  total,
  transition,
}: {
  points: ResolvedPoint[];
  unit?: string;
  total: number;
  transition: React.CSSProperties;
}) {
  const size = 128;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const positiveSum = points.reduce((sum, p) => sum + Math.max(0, p.liveValue), 0);

  let cumulative = 0;
  const segments = points.map((pt) => {
    const val = Math.max(0, pt.liveValue);
    const ratio = positiveSum > 0 ? val / positiveSum : 0;
    const dash = ratio * circumference;
    const offset = -cumulative * circumference;
    cumulative += ratio;
    return { pt, ratio, dash, offset };
  });

  return (
    <div className="flex items-center justify-center gap-4 w-full flex-wrap">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="shrink-0"
        role="img"
        aria-label="Donut chart"
      >
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="var(--vc-border)"
          strokeWidth={16}
        />
        <g transform={`rotate(-90 ${cx} ${cy})`}>
          {segments.map(({ pt, dash, offset }) => (
            <circle
              key={pt.id}
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke={pt.swatch}
              strokeWidth={16}
              strokeDasharray={`${dash} ${circumference}`}
              strokeDashoffset={offset}
              style={transition}
            >
              <title>
                {pt.label}: {formatMetric(pt.liveValue, unit)} (
                {positiveSum > 0 ? Math.round((Math.max(0, pt.liveValue) / positiveSum) * 100) : 0}
                %)
              </title>
            </circle>
          ))}
        </g>
        <text
          x={cx}
          y={cy - 2}
          textAnchor="middle"
          fontSize={14}
          fontWeight={700}
          fontFamily="ui-monospace, SFMono-Regular, monospace"
          fill="var(--vc-text)"
        >
          {formatMetric(total, unit)}
        </text>
        <text
          x={cx}
          y={cy + 12}
          textAnchor="middle"
          fontSize={8.5}
          fill="var(--vc-text-muted)"
        >
          TOTAL
        </text>
      </svg>

      <div className="flex-1 min-w-[120px] space-y-1">
        {segments.map(({ pt, ratio }) => (
          <div key={pt.id} className="flex items-center justify-between gap-2 text-[10px]">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: pt.swatch }}
              />
              <span className="truncate" style={{ color: "var(--vc-text)" }}>
                {pt.label}
              </span>
              {pt.isBound && (
                <Variable
                  className="w-2.5 h-2.5 shrink-0"
                  aria-hidden="true"
                  style={{ color: "var(--vc-accent)" }}
                />
              )}
            </div>
            <span
              className="font-mono tabular-nums shrink-0"
              style={{ color: "var(--vc-text-muted)" }}
            >
              {formatMetric(pt.liveValue, unit)} ({Math.round(ratio * 100)}%)
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ProgressChartView({
  points,
  unit,
  targetValue,
  transition,
}: {
  points: ResolvedPoint[];
  unit?: string;
  targetValue?: number;
  transition: React.CSSProperties;
}) {
  const maxRef =
    typeof targetValue === "number" && targetValue > 0
      ? targetValue
      : Math.max(100, ...points.map((p) => Math.max(0, p.liveValue)));

  return (
    <div className="w-full space-y-2.5">
      {points.map((pt) => {
        const pct = Math.max(0, Math.min(100, (Math.max(0, pt.liveValue) / maxRef) * 100));
        return (
          <div key={pt.id} className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-medium truncate" style={{ color: "var(--vc-text)" }}>
                  {pt.label}
                </span>
                {pt.isBound && (
                  <span
                    className="text-[9px] font-mono px-1 rounded border"
                    style={{
                      borderColor: "color-mix(in srgb, var(--vc-accent) 40%, transparent)",
                      color: "var(--vc-accent)",
                    }}
                  >
                    {`{{${pt.variableName}}}`}
                  </span>
                )}
              </div>
              <span
                className="font-mono font-semibold tabular-nums shrink-0"
                style={{ color: "var(--vc-text)" }}
              >
                {formatMetric(pt.liveValue, unit)}{" "}
                <span style={{ color: "var(--vc-text-muted)" }}>({Math.round(pct)}%)</span>
              </span>
            </div>
            <svg
              viewBox="0 0 240 12"
              className="w-full h-3"
              preserveAspectRatio="none"
              role="img"
              aria-label={`${pt.label} progress ${Math.round(pct)}%`}
            >
              <rect
                x={0}
                y={0}
                width={240}
                height={12}
                rx={6}
                fill="var(--vc-border)"
              />
              <rect
                x={0}
                y={0}
                width={(pct / 100) * 240}
                height={12}
                rx={6}
                fill={pt.swatch}
                style={transition}
              />
            </svg>
          </div>
        );
      })}
      {typeof targetValue === "number" && targetValue > 0 && (
        <div className="text-[10px] font-mono text-right" style={{ color: "var(--vc-text-muted)" }}>
          Target: {formatMetric(targetValue, unit)}
        </div>
      )}
    </div>
  );
}

function KpiChartView({
  points,
  primaryValue,
  targetValue,
  unit,
  subtitle,
  delta,
  transition,
}: {
  points: ResolvedPoint[];
  primaryValue: number;
  targetValue?: number;
  unit?: string;
  subtitle?: string;
  delta: { pct: number; label: string; positive: boolean } | null;
  transition: React.CSSProperties;
}) {
  const lead = points[0];
  const minV = Math.min(...points.map((p) => p.liveValue));
  const maxV = Math.max(minV + 1, ...points.map((p) => p.liveValue));
  const span = Math.max(1e-6, maxV - minV);
  const sparkPath =
    points.length > 1
      ? points
          .map((pt, idx) => {
            const x = (idx / (points.length - 1)) * 180;
            const y = 30 - ((pt.liveValue - minV) / span) * 24;
            return `${idx === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
          })
          .join(" ")
      : "";

  return (
    <div className="flex flex-col items-center justify-center text-center gap-2 w-full py-2">
      <div className="flex items-center gap-1.5">
        <span
          className="text-[11px] font-medium uppercase tracking-wide"
          style={{ color: "var(--vc-text-muted)" }}
        >
          {subtitle || lead?.label || "KPI"}
        </span>
        {lead?.isBound && (
          <span
            className="inline-flex items-center gap-0.5 text-[9px] font-mono px-1.5 py-0.5 rounded-full border"
            style={{
              borderColor: "color-mix(in srgb, var(--vc-accent) 45%, transparent)",
              backgroundColor: "color-mix(in srgb, var(--vc-accent) 12%, transparent)",
              color: "var(--vc-accent)",
            }}
          >
            <Variable className="w-2.5 h-2.5" aria-hidden="true" />
            {lead.variableName}
          </span>
        )}
      </div>

      <div
        aria-live="polite"
        className="text-4xl sm:text-[48px] leading-none font-bold tabular-nums tracking-tight"
        style={{ color: "var(--vc-text)" }}
      >
        {formatMetric(primaryValue, unit)}
      </div>

      {delta && <DeltaPill delta={delta} />}

      {(() => {
        const goal = typeof targetValue === "number" && Number.isFinite(targetValue) && targetValue > 0 ? targetValue : 0;
        if (goal <= 0) return null;
        const pct = Math.max(0, Math.min(100, (primaryValue / goal) * 100));
        const diff = primaryValue - goal;
        return (
          <div className="w-full max-w-[240px] mt-1 space-y-1">
            <div className="w-full h-2.5 rounded-full overflow-hidden bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)]">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${pct}%`,
                  backgroundColor: pct >= 100 ? "var(--vc-success)" : "var(--vc-accent)",
                  transition: "width 350ms ease",
                }}
              />
            </div>
            <div
              className="text-[11px] font-medium tabular-nums"
              style={{ color: diff >= 0 ? "var(--vc-success)" : "var(--vc-text-muted)" }}
            >
              {diff >= 0
                ? `${formatMetric(diff, unit)} over goal`
                : `${formatMetric(Math.abs(diff), unit)} short of ${formatMetric(goal, unit)}`}
            </div>
          </div>
        );
      })()}

      {sparkPath && (
        <svg
          viewBox="0 0 180 34"
          className="w-44 h-8 mt-1"
          role="img"
          aria-label="KPI trend sparkline"
        >
          <path
            d={sparkPath}
            fill="none"
            stroke="var(--vc-accent)"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            style={transition}
          />
        </svg>
      )}
    </div>
  );
}
