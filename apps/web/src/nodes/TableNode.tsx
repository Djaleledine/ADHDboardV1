"use client";

import type React from "react";
import { useMemo, useState } from "react";
import type {
  TableColumn,
  TableColumnKind,
  TableNodeData,
  TableRow,
  TableSummaryKind,
} from "@velocanvas/sync";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Link2,
  Plus,
  Send,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { evaluateFormulaLocal, variablesToNumericMap } from "../dataflow/adapters";
import {
  extractFirstNumber,
  formatNumberCompact,
  sanitizeVariableName,
} from "../dataflow/errors";
import type { FormulaEvalOutcome } from "../dataflow/types";
import { useTransfer } from "../components/dataflow/TransferContext";

export interface TableNodeProps {
  node: TableNodeData;
  onPatch: (patch: Partial<TableNodeData>) => void;
  readOnly?: boolean;
}

const COLUMN_KINDS: Array<{ id: TableColumnKind; label: string }> = [
  { id: "text", label: "Text" },
  { id: "number", label: "Number" },
  { id: "currency", label: "Currency" },
  { id: "status", label: "Status" },
  { id: "date", label: "Date" },
  { id: "checkbox", label: "Checkbox" },
  { id: "formula", label: "Formula" },
];

const SUMMARY_KINDS: Array<{ id: TableSummaryKind; label: string }> = [
  { id: "none", label: "None" },
  { id: "sum", label: "SUM" },
  { id: "avg", label: "AVG" },
  { id: "count", label: "COUNT" },
];

const STATUS_OPTIONS = ["Todo", "In Progress", "Review", "Done", "Blocked"] as const;

function makeId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function formatWithCurrency(value: number, col: TableColumn): string {
  const formatted = formatNumberCompact(value);
  if (col.kind === "currency") {
    const sym = col.currencySymbol?.trim() || "€";
    return `${sym}${formatted}`;
  }
  return formatted;
}

function statusStyle(value: string): React.CSSProperties {
  const lower = value.trim().toLowerCase();
  if (lower === "done" || lower === "complete" || lower === "completed" || lower === "approved") {
    return {
      color: "var(--vc-success)",
      borderColor: "color-mix(in srgb, var(--vc-success) 45%, transparent)",
      backgroundColor: "color-mix(in srgb, var(--vc-success) 14%, transparent)",
    };
  }
  if (lower === "blocked" || lower === "rejected" || lower === "overdue") {
    return {
      color: "var(--vc-danger)",
      borderColor: "color-mix(in srgb, var(--vc-danger) 45%, transparent)",
      backgroundColor: "color-mix(in srgb, var(--vc-danger) 14%, transparent)",
    };
  }
  if (lower === "in progress" || lower === "review" || lower === "pending") {
    return {
      color: "var(--vc-warning)",
      borderColor: "color-mix(in srgb, var(--vc-warning) 45%, transparent)",
      backgroundColor: "color-mix(in srgb, var(--vc-warning) 14%, transparent)",
    };
  }
  return {
    color: "var(--vc-accent)",
    borderColor: "color-mix(in srgb, var(--vc-accent) 40%, transparent)",
    backgroundColor: "color-mix(in srgb, var(--vc-accent) 12%, transparent)",
  };
}

function computeRowNumericVars(columns: TableColumn[], row: TableRow): Record<string, number> {
  const vars: Record<string, number> = {};
  for (const col of columns) {
    if (col.kind === "formula") continue;
    const raw = row.cells[col.id];
    let num: number | null = null;
    if (col.kind === "checkbox") {
      num = raw === true ? 1 : 0;
    } else if (typeof raw === "number" && Number.isFinite(raw)) {
      num = raw;
    } else if (col.kind === "number" || col.kind === "currency") {
      num = extractFirstNumber(raw);
    }
    if (num !== null && Number.isFinite(num)) {
      const varKey = sanitizeVariableName(col.name);
      vars[varKey] = num;
      const lowerKey = varKey.toLowerCase();
      if (!(lowerKey in vars)) {
        vars[lowerKey] = num;
      }
    }
  }
  return vars;
}

function getRowLabel(columns: TableColumn[], row: TableRow, rowIndex: number): string {
  const labelCol = columns.find((c) => c.kind === "text") ?? columns[0];
  if (!labelCol) return `Row ${rowIndex + 1}`;
  const raw = row.cells[labelCol.id];
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  if (typeof raw === "number" && Number.isFinite(raw)) return formatNumberCompact(raw);
  return `Row ${rowIndex + 1}`;
}

/**
 * Interactive typed mini-spreadsheet node with live formula evaluation, inline error tips,
 * summary rollups, linked-row badges, and one-click Send via Arrow actions.
 */
export function TableNode({ node, onPatch, readOnly = false }: TableNodeProps) {
  const { variables, openSendViaArrow } = useTransfer();
  const [activeMenuColId, setActiveMenuColId] = useState<string | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ rowId: string; colId: string } | null>(null);
  const [activeErrorKey, setActiveErrorKey] = useState<string | null>(null);

  const columns = useMemo<TableColumn[]>(() => node.columns ?? [], [node.columns]);
  const rows = useMemo<TableRow[]>(() => node.rows ?? [], [node.rows]);

  const boardNumericVars = useMemo(() => variablesToNumericMap(variables), [variables]);

  const formulaResultsByRow = useMemo(() => {
    const out = new Map<string, Record<string, FormulaEvalOutcome>>();
    const formulaCols = columns.filter((c) => c.kind === "formula");
    if (formulaCols.length === 0) return out;
    for (const row of rows) {
      const rowNumericVars = computeRowNumericVars(columns, row);
      const evalVars = { ...boardNumericVars, ...rowNumericVars };
      const rowMap: Record<string, FormulaEvalOutcome> = {};
      for (const fCol of formulaCols) {
        const expr = fCol.formula?.trim() ?? "";
        rowMap[fCol.id] = evaluateFormulaLocal(expr, evalVars);
      }
      out.set(row.id, rowMap);
    }
    return out;
  }, [columns, rows, boardNumericVars]);

  const summariesByCol = useMemo(() => {
    const out = new Map<
      string,
      { kind: Exclude<TableSummaryKind, "none">; value: number; formatted: string }
    >();
    for (const col of columns) {
      const kind = col.summary ?? "none";
      if (kind === "none") continue;
      if (kind === "count") {
        const count = rows.filter((row) => {
          if (col.kind === "formula") {
            return formulaResultsByRow.get(row.id)?.[col.id]?.ok === true;
          }
          const raw = row.cells[col.id];
          if (col.kind === "checkbox") return raw === true;
          return raw !== undefined && raw !== null && String(raw).trim() !== "";
        }).length;
        out.set(col.id, { kind, value: count, formatted: String(count) });
        continue;
      }

      const values: number[] = [];
      for (const row of rows) {
        if (col.kind === "formula") {
          const outcome = formulaResultsByRow.get(row.id)?.[col.id];
          if (outcome?.ok && Number.isFinite(outcome.value)) {
            values.push(outcome.value);
          }
        } else {
          const num = extractFirstNumber(row.cells[col.id]);
          if (num !== null && Number.isFinite(num)) {
            values.push(num);
          }
        }
      }

      if (kind === "sum") {
        const sum = values.reduce((acc, v) => acc + v, 0);
        out.set(col.id, {
          kind,
          value: sum,
          formatted: formatWithCurrency(sum, col),
        });
      } else if (kind === "avg") {
        const avg = values.length > 0 ? values.reduce((acc, v) => acc + v, 0) / values.length : 0;
        out.set(col.id, {
          kind,
          value: avg,
          formatted: formatWithCurrency(avg, col),
        });
      }
    }
    return out;
  }, [columns, rows, formulaResultsByRow]);

  const selectedCellInfo = useMemo(() => {
    if (!selectedCell) return null;
    const rowIdx = rows.findIndex((r) => r.id === selectedCell.rowId);
    const col = columns.find((c) => c.id === selectedCell.colId);
    if (rowIdx < 0 || !col) return null;
    const row = rows[rowIdx]!;
    const rowLabel = getRowLabel(columns, row, rowIdx);

    if (col.kind === "formula") {
      const outcome = formulaResultsByRow.get(row.id)?.[col.id];
      const numericValue = outcome?.ok ? outcome.value : undefined;
      return {
        row,
        col,
        rowIdx,
        label: `${rowLabel} · ${col.name}`,
        displayValue: outcome?.ok ? formatWithCurrency(outcome.value, col) : outcome?.formatted ?? "ERR",
        rawValue: outcome?.ok ? outcome.value : outcome?.formatted ?? "",
        numericValue,
        suggestedVarName: sanitizeVariableName(`${rowLabel}_${col.name}`),
      };
    }

    const raw = row.cells[col.id];
    let numericValue: number | undefined;
    if (col.kind === "checkbox") {
      numericValue = raw === true ? 1 : 0;
    } else if (typeof raw === "number" && Number.isFinite(raw)) {
      numericValue = raw;
    } else {
      const extracted = extractFirstNumber(raw);
      if (extracted !== null) numericValue = extracted;
    }

    const displayValue =
      col.kind === "checkbox"
        ? raw === true
          ? "Checked"
          : "Unchecked"
        : typeof numericValue === "number" && (col.kind === "number" || col.kind === "currency")
          ? formatWithCurrency(numericValue, col)
          : String(raw ?? "");

    return {
      row,
      col,
      rowIdx,
      label: `${rowLabel} · ${col.name}`,
      displayValue: displayValue || "(empty)",
      rawValue: raw ?? "",
      numericValue,
      suggestedVarName: sanitizeVariableName(`${rowLabel}_${col.name}`),
    };
  }, [selectedCell, rows, columns, formulaResultsByRow]);

  const updateCell = (rowId: string, colId: string, value: string | number | boolean) => {
    if (readOnly) return;
    onPatch({
      rows: rows.map((row) =>
        row.id === rowId
          ? {
              ...row,
              cells: {
                ...row.cells,
                [colId]: value,
              },
            }
          : row
      ),
    });
  };

  const updateColumn = (colId: string, patch: Partial<TableColumn>) => {
    if (readOnly) return;
    onPatch({
      columns: columns.map((col) => (col.id === colId ? { ...col, ...patch } : col)),
    });
  };

  const addColumn = () => {
    if (readOnly) return;
    const nextIdx = columns.length + 1;
    const newCol: TableColumn = {
      id: makeId("col"),
      name: `Column ${nextIdx}`,
      kind: "number",
      summary: "sum",
    };
    onPatch({ columns: [...columns, newCol] });
    setActiveMenuColId(newCol.id);
  };

  const deleteColumn = (colId: string) => {
    if (readOnly || columns.length <= 1) return;
    const nextCols = columns.filter((c) => c.id !== colId);
    const nextRows = rows.map((row) => {
      const nextCells = { ...row.cells };
      delete nextCells[colId];
      return { ...row, cells: nextCells };
    });
    if (activeMenuColId === colId) setActiveMenuColId(null);
    if (selectedCell?.colId === colId) setSelectedCell(null);
    onPatch({ columns: nextCols, rows: nextRows });
  };

  const addRow = () => {
    if (readOnly) return;
    const cells: Record<string, string | number | boolean> = {};
    for (const col of columns) {
      if (col.kind === "checkbox") cells[col.id] = false;
      else if (col.kind === "number" || col.kind === "currency") cells[col.id] = 0;
      else if (col.kind === "status") cells[col.id] = "Todo";
      else if (col.kind === "date") cells[col.id] = "";
      else if (col.kind === "text") cells[col.id] = `Item ${rows.length + 1}`;
    }
    const newRow: TableRow = { id: makeId("row"), cells };
    onPatch({ rows: [...rows, newRow] });
  };

  const deleteRow = (rowId: string) => {
    if (readOnly) return;
    if (selectedCell?.rowId === rowId) setSelectedCell(null);
    onPatch({ rows: rows.filter((r) => r.id !== rowId) });
  };

  const handleSendSelectedCell = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!selectedCellInfo || readOnly) return;
    const rect = e.currentTarget.getBoundingClientRect();
    openSendViaArrow(
      {
        nodeId: node.id,
        nodeType: "table",
        kind: typeof selectedCellInfo.numericValue === "number" ? "number" : "text",
        label: selectedCellInfo.label,
        rawValue: selectedCellInfo.rawValue,
        numericValue: selectedCellInfo.numericValue,
        rowId: selectedCellInfo.row.id,
        columnId: selectedCellInfo.col.id,
        itemId: selectedCellInfo.row.id,
        suggestedVarName: selectedCellInfo.suggestedVarName,
      },
      { x: rect.right, y: rect.top }
    );
  };

  const handleSendSummary = (
    e: React.MouseEvent<HTMLButtonElement>,
    col: TableColumn,
    summary: { kind: Exclude<TableSummaryKind, "none">; value: number; formatted: string }
  ) => {
    e.stopPropagation();
    if (readOnly) return;
    const rect = e.currentTarget.getBoundingClientRect();
    openSendViaArrow(
      {
        nodeId: node.id,
        nodeType: "table",
        kind: "number",
        label: `${col.name} (${summary.kind.toUpperCase()})`,
        rawValue: summary.value,
        numericValue: summary.value,
        columnId: col.id,
        field: `summary:${summary.kind}`,
        suggestedVarName: sanitizeVariableName(`${col.name}_${summary.kind}`),
      },
      { x: rect.right, y: rect.top }
    );
  };

  const handleSendRow = (
    e: React.MouseEvent<HTMLButtonElement>,
    row: TableRow,
    rowIdx: number
  ) => {
    e.stopPropagation();
    if (readOnly) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const rowLabel = getRowLabel(columns, row, rowIdx);
    const enrichedCells: Record<string, string | number | boolean> = { ...row.cells };
    let firstNumeric: number | undefined;
    for (const col of columns) {
      if (col.kind === "formula") {
        const outcome = formulaResultsByRow.get(row.id)?.[col.id];
        if (outcome?.ok) {
          enrichedCells[col.id] = outcome.value;
          if (firstNumeric === undefined) firstNumeric = outcome.value;
        }
      } else if (
        firstNumeric === undefined &&
        (col.kind === "number" || col.kind === "currency")
      ) {
        const num = extractFirstNumber(row.cells[col.id]);
        if (num !== null) firstNumeric = num;
      }
    }

    openSendViaArrow(
      {
        nodeId: node.id,
        nodeType: "table",
        kind: "row",
        label: rowLabel,
        rawValue: { id: row.id, title: rowLabel, cells: enrichedCells },
        numericValue: firstNumeric,
        rowId: row.id,
        itemId: row.id,
        suggestedVarName: sanitizeVariableName(rowLabel),
      },
      { x: rect.right, y: rect.top }
    );
  };

  const activeMenuCol = activeMenuColId
    ? columns.find((c) => c.id === activeMenuColId) ?? null
    : null;

  return (
    <div
      className="flex flex-col h-full min-h-0"
      style={{
        backgroundColor: "var(--vc-surface)",
        color: "var(--vc-text)",
      }}
    >
      {/* Top Toolbar */}
      <div
        className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b shrink-0"
        style={{
          borderColor: "var(--vc-border)",
          backgroundColor: "var(--vc-surface-elevated)",
        }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="text-[11px] font-medium truncate"
            style={{ color: "var(--vc-text-muted)" }}
          >
            {rows.length} row{rows.length === 1 ? "" : "s"} · {columns.length} col
            {columns.length === 1 ? "" : "s"}
          </span>
        </div>
        {!readOnly && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={addRow}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors hover:opacity-90"
              style={{
                borderColor: "var(--vc-border)",
                backgroundColor: "var(--vc-surface)",
                color: "var(--vc-text)",
              }}
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              Row
            </button>
            <button
              type="button"
              onClick={addColumn}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors hover:opacity-90"
              style={{
                borderColor: "color-mix(in srgb, var(--vc-accent) 45%, transparent)",
                backgroundColor: "color-mix(in srgb, var(--vc-accent) 14%, transparent)",
                color: "var(--vc-accent)",
              }}
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              Col
            </button>
          </div>
        )}
      </div>

      {/* Selected Cell Send Bar */}
      {selectedCellInfo && !readOnly && (
        <div
          className="flex items-center justify-between gap-2 px-2.5 py-1 border-b text-[10px] shrink-0"
          style={{
            borderColor: "color-mix(in srgb, var(--vc-accent) 35%, transparent)",
            backgroundColor: "color-mix(in srgb, var(--vc-accent) 10%, transparent)",
          }}
        >
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <span className="font-semibold truncate" style={{ color: "var(--vc-accent)" }}>
              {selectedCellInfo.label}:
            </span>
            <span className="font-mono truncate" style={{ color: "var(--vc-text)" }}>
              {selectedCellInfo.displayValue}
            </span>
            {typeof selectedCellInfo.numericValue === "number" && (
              <span
                className="font-mono px-1 rounded text-[9px] shrink-0"
                style={{
                  backgroundColor: "var(--vc-surface)",
                  color: "var(--vc-text-muted)",
                  border: "1px solid var(--vc-border)",
                }}
              >
                {`{{${selectedCellInfo.suggestedVarName}}}`}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleSendSelectedCell}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold transition-opacity hover:opacity-90"
              style={{
                backgroundColor: "var(--vc-accent)",
                color: "var(--vc-accent-contrast)",
              }}
            >
              <Send className="w-2.5 h-2.5" aria-hidden="true" />
              Send via Arrow
            </button>
            <button
              type="button"
              aria-label="Clear cell selection"
              onClick={() => setSelectedCell(null)}
              className="p-0.5 rounded hover:opacity-80"
              style={{ color: "var(--vc-text-muted)" }}
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Column Config Panel */}
      {activeMenuCol && !readOnly && (
        <div
          data-wheel-trap="true"
          className="px-2.5 py-2 border-b space-y-1.5 text-[11px] shrink-0 overscroll-contain"
          style={{
            borderColor: "var(--vc-border-strong)",
            backgroundColor: "var(--vc-surface-elevated)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: "var(--vc-accent)" }}>
              Column Settings
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={columns.length <= 1}
                onClick={() => deleteColumn(activeMenuCol.id)}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] disabled:opacity-40"
                style={{
                  color: "var(--vc-danger)",
                  border: "1px solid color-mix(in srgb, var(--vc-danger) 35%, transparent)",
                  backgroundColor: "color-mix(in srgb, var(--vc-danger) 10%, transparent)",
                }}
              >
                <Trash2 className="w-2.5 h-2.5" aria-hidden="true" />
                Delete
              </button>
              <button
                type="button"
                aria-label="Close column settings"
                onClick={() => setActiveMenuColId(null)}
                className="p-0.5 rounded"
                style={{ color: "var(--vc-text-muted)" }}
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <label className="flex flex-col gap-0.5">
              <span className="text-[9px] uppercase" style={{ color: "var(--vc-text-muted)" }}>
                Name
              </span>
              <input
                type="text"
                value={activeMenuCol.name}
                onChange={(e) => updateColumn(activeMenuCol.id, { name: e.target.value })}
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
                Type
              </span>
              <select
                value={activeMenuCol.kind}
                onChange={(e) =>
                  updateColumn(activeMenuCol.id, {
                    kind: e.target.value as TableColumnKind,
                    ...(e.target.value === "currency" && !activeMenuCol.currencySymbol
                      ? { currencySymbol: "€" }
                      : {}),
                  })
                }
                className="px-1 py-1 rounded border text-[11px] outline-none"
                style={{
                  backgroundColor: "var(--vc-surface)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text)",
                }}
              >
                {COLUMN_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[9px] uppercase" style={{ color: "var(--vc-text-muted)" }}>
                Summary
              </span>
              <select
                value={activeMenuCol.summary ?? "none"}
                onChange={(e) =>
                  updateColumn(activeMenuCol.id, {
                    summary: e.target.value as TableSummaryKind,
                  })
                }
                className="px-1 py-1 rounded border text-[11px] outline-none"
                style={{
                  backgroundColor: "var(--vc-surface)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text)",
                }}
              >
                {SUMMARY_KINDS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {activeMenuCol.kind === "currency" && (
            <label className="flex items-center gap-2 text-[10px]">
              <span style={{ color: "var(--vc-text-muted)" }}>Symbol:</span>
              <input
                type="text"
                maxLength={4}
                value={activeMenuCol.currencySymbol ?? "€"}
                onChange={(e) =>
                  updateColumn(activeMenuCol.id, { currencySymbol: e.target.value })
                }
                className="w-16 px-1.5 py-0.5 rounded border font-mono text-[11px] outline-none"
                style={{
                  backgroundColor: "var(--vc-surface)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text)",
                }}
              />
            </label>
          )}

          {activeMenuCol.kind === "formula" && (
            <div className="space-y-1">
              <label className="flex flex-col gap-0.5">
                <span className="text-[9px] uppercase" style={{ color: "var(--vc-text-muted)" }}>
                  Formula (uses column names &amp; board variables)
                </span>
                <input
                  type="text"
                  value={activeMenuCol.formula ?? ""}
                  placeholder="e.g. qty * unit_price * (1 - discount)"
                  onChange={(e) => updateColumn(activeMenuCol.id, { formula: e.target.value })}
                  className="w-full px-2 py-1 rounded border font-mono text-[11px] outline-none"
                  style={{
                    backgroundColor: "var(--vc-surface)",
                    borderColor: "var(--vc-border)",
                    color: "var(--vc-accent)",
                  }}
                />
              </label>
            </div>
          )}
        </div>
      )}

      {/* Spreadsheet Grid */}
      <div
        data-wheel-trap="true"
        className="flex-1 min-h-0 overflow-auto overscroll-contain"
      >
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr
              style={{
                backgroundColor: "var(--vc-surface-elevated)",
              }}
            >
              {columns.map((col) => {
                const isMenuOpen = activeMenuColId === col.id;
                return (
                  <th
                    key={col.id}
                    scope="col"
                    className="sticky top-0 z-10 px-2 py-1.5 text-left font-semibold border-b border-r whitespace-nowrap"
                    style={{
                      backgroundColor: isMenuOpen
                        ? "color-mix(in srgb, var(--vc-accent) 14%, var(--vc-surface-elevated))"
                        : "var(--vc-surface-elevated)",
                      borderColor: "var(--vc-border)",
                      color: "var(--vc-text)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="truncate max-w-[120px]">{col.name}</span>
                        <span
                          className="text-[9px] font-mono uppercase px-1 rounded"
                          style={{
                            color: col.kind === "formula" ? "var(--vc-accent)" : "var(--vc-text-muted)",
                            backgroundColor: "var(--vc-surface)",
                            border: "1px solid var(--vc-border)",
                          }}
                        >
                          {col.kind === "formula" ? "fx" : col.kind.slice(0, 3)}
                        </span>
                      </div>
                      {!readOnly && (
                        <button
                          type="button"
                          aria-label={`Configure column ${col.name}`}
                          aria-expanded={isMenuOpen}
                          onClick={() => setActiveMenuColId(isMenuOpen ? null : col.id)}
                          className="p-0.5 rounded transition-opacity hover:opacity-100 opacity-70"
                          style={{
                            color: isMenuOpen ? "var(--vc-accent)" : "var(--vc-text-muted)",
                          }}
                        >
                          <Settings2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </th>
                );
              })}
              <th
                scope="col"
                className="sticky top-0 z-10 px-1.5 py-1.5 text-right border-b w-[72px]"
                style={{
                  backgroundColor: "var(--vc-surface-elevated)",
                  borderColor: "var(--vc-border)",
                  color: "var(--vc-text-muted)",
                }}
              >
                <span className="sr-only">Row actions</span>
              </th>
            </tr>
          </thead>

          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + 1}
                  className="px-3 py-6 text-center text-xs"
                  style={{ color: "var(--vc-text-muted)" }}
                >
                  No rows yet.
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={addRow}
                      className="ml-2 underline font-medium"
                      style={{ color: "var(--vc-accent)" }}
                    >
                      Add a row
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              rows.map((row, rowIdx) => (
                <tr
                  key={row.id}
                  className="group transition-colors"
                  style={{
                    borderBottom: "1px solid var(--vc-border)",
                  }}
                >
                  {columns.map((col) => {
                    const isSelected =
                      selectedCell?.rowId === row.id && selectedCell?.colId === col.id;
                    const cellKey = `${row.id}:${col.id}`;
                    const cellVal = row.cells[col.id];
                    const formulaOutcome =
                      col.kind === "formula"
                        ? formulaResultsByRow.get(row.id)?.[col.id]
                        : undefined;

                    return (
                      <td
                        key={col.id}
                        className="px-1.5 py-1 border-r align-middle"
                        style={{
                          borderColor: "var(--vc-border)",
                          backgroundColor: isSelected
                            ? "color-mix(in srgb, var(--vc-accent) 12%, transparent)"
                            : "transparent",
                          boxShadow: isSelected
                            ? "inset 0 0 0 1px var(--vc-accent)"
                            : undefined,
                        }}
                      >
                        {col.kind === "formula" ? (
                          <div className="relative flex items-center justify-between gap-1 min-w-[76px]">
                            <button
                              type="button"
                              onClick={() => setSelectedCell({ rowId: row.id, colId: col.id })}
                              className="flex-1 text-right font-mono text-[11px] font-semibold px-1 py-0.5 rounded truncate"
                              style={{
                                color: formulaOutcome?.ok
                                  ? "var(--vc-accent)"
                                  : "var(--vc-danger)",
                              }}
                              title={
                                formulaOutcome?.ok
                                  ? `=${col.formula ?? ""}`
                                  : `${formulaOutcome?.errorMessage ?? "Formula error"}${
                                      formulaOutcome?.tip ? ` — Tip: ${formulaOutcome.tip}` : ""
                                    }`
                              }
                            >
                              {formulaOutcome?.ok
                                ? formatWithCurrency(formulaOutcome.value, col)
                                : formulaOutcome?.formatted ?? "ERR"}
                            </button>
                            {formulaOutcome && !formulaOutcome.ok && (
                              <button
                                type="button"
                                aria-label={`Show formula error for ${col.name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveErrorKey(activeErrorKey === cellKey ? null : cellKey);
                                }}
                                className="p-0.5 rounded shrink-0"
                                style={{ color: "var(--vc-danger)" }}
                              >
                                <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                              </button>
                            )}
                            {activeErrorKey === cellKey && formulaOutcome && !formulaOutcome.ok && (
                              <div
                                role="alert"
                                className="absolute right-0 top-full mt-1 z-30 w-56 p-2 rounded-lg border text-[10px] space-y-1 shadow-lg"
                                style={{
                                  backgroundColor: "var(--vc-surface-popover)",
                                  borderColor: "var(--vc-danger)",
                                  color: "var(--vc-text)",
                                }}
                              >
                                <div className="flex items-start justify-between gap-1">
                                  <span className="font-semibold" style={{ color: "var(--vc-danger)" }}>
                                    {formulaOutcome.errorMessage || "Formula error"}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label="Dismiss error tip"
                                    onClick={() => setActiveErrorKey(null)}
                                    style={{ color: "var(--vc-text-muted)" }}
                                  >
                                    <X className="w-3 h-3" aria-hidden="true" />
                                  </button>
                                </div>
                                {formulaOutcome.tip && (
                                  <p className="leading-snug" style={{ color: "var(--vc-text-muted)" }}>
                                    <strong style={{ color: "var(--vc-text)" }}>Tip:</strong>{" "}
                                    {formulaOutcome.tip}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        ) : col.kind === "checkbox" ? (
                          <div className="flex items-center justify-center">
                            <input
                              type="checkbox"
                              checked={cellVal === true}
                              disabled={readOnly}
                              aria-label={`${getRowLabel(columns, row, rowIdx)} ${col.name}`}
                              onFocus={() => setSelectedCell({ rowId: row.id, colId: col.id })}
                              onChange={(e) => {
                                setSelectedCell({ rowId: row.id, colId: col.id });
                                updateCell(row.id, col.id, e.target.checked);
                              }}
                              className="w-3.5 h-3.5 rounded accent-sky-500 cursor-pointer disabled:cursor-default"
                            />
                          </div>
                        ) : col.kind === "status" ? (
                          <select
                            value={typeof cellVal === "string" ? cellVal : String(cellVal ?? "Todo")}
                            disabled={readOnly}
                            aria-label={`${getRowLabel(columns, row, rowIdx)} ${col.name}`}
                            onFocus={() => setSelectedCell({ rowId: row.id, colId: col.id })}
                            onChange={(e) => {
                              setSelectedCell({ rowId: row.id, colId: col.id });
                              updateCell(row.id, col.id, e.target.value);
                            }}
                            className="w-full min-w-[92px] px-1.5 py-0.5 rounded-full border text-[10px] font-semibold outline-none disabled:opacity-70"
                            style={statusStyle(String(cellVal ?? "Todo"))}
                          >
                            {typeof cellVal === "string" &&
                              cellVal.trim() !== "" &&
                              !STATUS_OPTIONS.includes(cellVal as (typeof STATUS_OPTIONS)[number]) && (
                                <option value={cellVal}>{cellVal}</option>
                              )}
                            {STATUS_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : col.kind === "date" ? (
                          <input
                            type="date"
                            value={typeof cellVal === "string" ? cellVal : ""}
                            disabled={readOnly}
                            aria-label={`${getRowLabel(columns, row, rowIdx)} ${col.name}`}
                            onFocus={() => setSelectedCell({ rowId: row.id, colId: col.id })}
                            onChange={(e) => updateCell(row.id, col.id, e.target.value)}
                            className="w-full min-w-[106px] bg-transparent px-1 py-0.5 text-[11px] font-mono outline-none disabled:opacity-70"
                            style={{ color: "var(--vc-text)" }}
                          />
                        ) : col.kind === "number" || col.kind === "currency" ? (
                          <div className="flex items-center gap-0.5 min-w-[74px]">
                            {col.kind === "currency" && (
                              <span
                                className="text-[10px] font-mono select-none"
                                style={{ color: "var(--vc-text-muted)" }}
                              >
                                {col.currencySymbol?.trim() || "€"}
                              </span>
                            )}
                            <input
                              type="number"
                              step="any"
                              value={
                                typeof cellVal === "number" && Number.isFinite(cellVal)
                                  ? cellVal
                                  : typeof cellVal === "string"
                                    ? cellVal
                                    : ""
                              }
                              disabled={readOnly}
                              aria-label={`${getRowLabel(columns, row, rowIdx)} ${col.name}`}
                              onFocus={() => setSelectedCell({ rowId: row.id, colId: col.id })}
                              onChange={(e) => {
                                const rawStr = e.target.value;
                                if (rawStr === "") {
                                  updateCell(row.id, col.id, "");
                                  return;
                                }
                                const parsed = Number(rawStr);
                                updateCell(
                                  row.id,
                                  col.id,
                                  Number.isFinite(parsed) ? parsed : rawStr
                                );
                              }}
                              className="w-full bg-transparent px-1 py-0.5 text-right text-[11px] font-mono outline-none disabled:opacity-70"
                              style={{ color: "var(--vc-text)" }}
                            />
                          </div>
                        ) : (
                          <input
                            type="text"
                            value={cellVal === undefined || cellVal === null ? "" : String(cellVal)}
                            disabled={readOnly}
                            aria-label={`${getRowLabel(columns, row, rowIdx)} ${col.name}`}
                            onFocus={() => setSelectedCell({ rowId: row.id, colId: col.id })}
                            onChange={(e) => updateCell(row.id, col.id, e.target.value)}
                            className="w-full min-w-[84px] bg-transparent px-1 py-0.5 text-[11px] outline-none disabled:opacity-70"
                            style={{ color: "var(--vc-text)" }}
                          />
                        )}
                      </td>
                    );
                  })}

                  {/* Row Actions + Linked Badge */}
                  <td className="px-1.5 py-1 text-right whitespace-nowrap align-middle">
                    <div className="inline-flex items-center gap-1">
                      {row.linkedRef && (
                        <span
                          className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-mono border"
                          style={{
                            borderColor: "color-mix(in srgb, var(--vc-success) 40%, transparent)",
                            backgroundColor: "color-mix(in srgb, var(--vc-success) 12%, transparent)",
                            color: "var(--vc-success)",
                          }}
                          title={`Linked (${row.linkedRef.mode})${
                            row.linkedRef.variableName ? ` · {{${row.linkedRef.variableName}}}` : ""
                          }`}
                        >
                          <Link2 className="w-2.5 h-2.5" aria-hidden="true" />
                          {row.linkedRef.mode === "two-way" ? (
                            <ArrowLeftRight className="w-2.5 h-2.5" aria-hidden="true" />
                          ) : (
                            <ArrowRight className="w-2.5 h-2.5" aria-hidden="true" />
                          )}
                        </span>
                      )}
                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            aria-label={`Send row ${getRowLabel(columns, row, rowIdx)} via arrow`}
                            title="Send row via Arrow"
                            onClick={(e) => handleSendRow(e, row, rowIdx)}
                            className="p-1 rounded transition-opacity hover:opacity-100 opacity-70"
                            style={{ color: "var(--vc-accent)" }}
                          >
                            <Send className="w-3 h-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete row ${getRowLabel(columns, row, rowIdx)}`}
                            title="Delete row"
                            onClick={() => deleteRow(row.id)}
                            className="p-1 rounded transition-opacity hover:opacity-100 opacity-50"
                            style={{ color: "var(--vc-danger)" }}
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>

          {/* Footer Summary Rollup Bar */}
          {columns.some((c) => (c.summary ?? "none") !== "none") && (
            <tfoot>
              <tr
                className="border-t"
                style={{
                  borderColor: "var(--vc-border-strong)",
                  backgroundColor: "var(--vc-surface-elevated)",
                }}
              >
                {columns.map((col) => {
                  const summary = summariesByCol.get(col.id);
                  return (
                    <td
                      key={col.id}
                      className="px-2 py-1.5 border-r whitespace-nowrap"
                      style={{ borderColor: "var(--vc-border)" }}
                    >
                      {summary ? (
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className="text-[9px] font-mono uppercase tracking-wide"
                            style={{ color: "var(--vc-text-muted)" }}
                          >
                            {summary.kind}
                          </span>
                          <div className="flex items-center gap-1">
                            <span
                              className="text-[11px] font-mono font-bold tabular-nums"
                              style={{ color: "var(--vc-success)" }}
                            >
                              {summary.formatted}
                            </span>
                            {!readOnly && (
                              <button
                                type="button"
                                aria-label={`Send ${col.name} ${summary.kind.toUpperCase()} via arrow`}
                                title={`Send ${col.name} ${summary.kind.toUpperCase()} via Arrow`}
                                onClick={(e) => handleSendSummary(e, col, summary)}
                                className="p-0.5 rounded transition-opacity hover:opacity-100 opacity-75"
                                style={{ color: "var(--vc-accent)" }}
                              >
                                <Send className="w-2.5 h-2.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[10px]" style={{ color: "var(--vc-text-muted)" }}>
                          —
                        </span>
                      )}
                    </td>
                  );
                })}
                <td className="px-2 py-1.5" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
