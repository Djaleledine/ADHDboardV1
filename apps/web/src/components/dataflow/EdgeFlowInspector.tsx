"use client";

import React from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Unlink,
  Variable,
  X,
} from "lucide-react";
import type { CanvasEdge } from "@velocanvas/sync";
import { formatNumberCompact } from "../../dataflow/errors";
import { useTransfer } from "./TransferContext";

export interface EdgeFlowInspectorProps {
  edge: CanvasEdge;
  onClose?: () => void;
  className?: string;
}

/**
 * Compact inspector listing all active `EdgeTransferBinding`s on a selected arrow,
 * with inline numeric editors for Two-Way variables, 1-click direction toggle, unlink,
 * and prominent error diagnostics with actionable tips.
 */
export function EdgeFlowInspector({ edge, onClose, className = "" }: EdgeFlowInspectorProps) {
  const {
    nodes,
    variables,
    updateVariable,
    unlinkBinding,
    toggleBindingMode,
    readOnly = false,
  } = useTransfer();

  const sourceNode = nodes.find((n) => n.id === edge.fromNodeId);
  const targetNode = nodes.find((n) => n.id === edge.toNodeId);
  const bindings = edge.bindings ?? [];

  return (
    <div
      data-wheel-trap="true"
      className={`rounded-2xl border border-[var(--vc-border-strong)] bg-[var(--vc-surface-popover)] text-[var(--vc-text)] shadow-[var(--vc-shadow-popover)] backdrop-blur-xl overflow-hidden flex flex-col max-h-[60vh] ${className}`}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] shrink-0">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold truncate">Arrow Data Flow</p>
          <p className="text-[10px] text-[var(--vc-text-muted)] truncate">
            {sourceNode?.title || sourceNode?.type || "Source"} →{" "}
            {targetNode?.title || targetNode?.type || "Target"}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edge flow inspector"
            className="p-1 rounded-lg text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div
        data-wheel-trap="true"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5 space-y-2"
      >
        {bindings.length === 0 ? (
          <p className="text-[11px] text-[var(--vc-text-muted)] py-3 text-center">
            No live bindings on this arrow yet. Open any card item&apos;s Send via Arrow menu to
            link data.
          </p>
        ) : (
          bindings.map((binding) => {
            const linkedVar = binding.variableName ? variables[binding.variableName] : undefined;
            const isTwoWay = binding.mode === "two-way";
            return (
              <div
                key={binding.id}
                className="rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface)] p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">
                      {binding.sourceSelector.label || binding.payloadKind}
                    </p>
                    <p className="text-[10px] text-[var(--vc-text-muted)] truncate">
                      {binding.payloadKind} · {isTwoWay ? "Two-way sync" : "One-way live link"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => toggleBindingMode(edge.id, binding.id)}
                      title={isTwoWay ? "Switch to One-Way (→)" : "Switch to Two-Way (↔)"}
                      aria-label={isTwoWay ? "Switch binding to one-way" : "Switch binding to two-way"}
                      style={
                        isTwoWay
                          ? {
                              backgroundColor: "color-mix(in srgb, var(--vc-accent) 15%, transparent)",
                              borderColor: "color-mix(in srgb, var(--vc-accent) 50%, transparent)",
                            }
                          : undefined
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-1 text-[10px] font-semibold transition-colors disabled:opacity-50 ${
                        isTwoWay
                          ? "text-[var(--vc-accent)]"
                          : "border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
                      }`}
                    >
                      {isTwoWay ? (
                        <ArrowLeftRight className="w-3 h-3" />
                      ) : (
                        <ArrowRight className="w-3 h-3" />
                      )}
                      {isTwoWay ? "↔" : "→"}
                    </button>
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => unlinkBinding(edge.id, binding.id)}
                      title="Unlink binding (keeps card data intact)"
                      aria-label="Unlink binding"
                      className="p-1 rounded-lg border border-[var(--vc-border)] text-[var(--vc-text-muted)] hover:text-[var(--vc-danger)] hover:border-[var(--vc-danger)] transition-colors disabled:opacity-50"
                    >
                      <Unlink className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Inline variable editor (editable when two-way) */}
                {binding.variableName && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2 py-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-[var(--vc-accent)] truncate">
                      <Variable className="w-3 h-3 shrink-0" />
                      {`{{${binding.variableName}}}`}
                    </span>
                    {isTwoWay && linkedVar && !readOnly ? (
                      <input
                        type="number"
                        value={linkedVar.value}
                        onChange={(e) => {
                          const num = Number(e.target.value);
                          if (Number.isFinite(num)) {
                            updateVariable(binding.variableName!, num, edge.toNodeId);
                          }
                        }}
                        aria-label={`Edit variable ${binding.variableName}`}
                        className="w-24 rounded-md border border-[var(--vc-border-strong)] bg-[var(--vc-surface)] px-1.5 py-0.5 text-right text-xs font-mono text-[var(--vc-text)] focus:outline-none focus:ring-1 focus:ring-[var(--vc-focus-ring)]"
                      />
                    ) : (
                      <span className="text-xs font-mono text-[var(--vc-text)]">
                        {linkedVar ? formatNumberCompact(linkedVar.value) : "—"}
                      </span>
                    )}
                  </div>
                )}

                {/* Prominent Error + Tip card */}
                {binding.error && (
                  <div
                    role="alert"
                    style={{
                      backgroundColor: "color-mix(in srgb, var(--vc-danger) 10%, transparent)",
                      borderColor: "color-mix(in srgb, var(--vc-danger) 45%, transparent)",
                    }}
                    className="rounded-lg border p-2 space-y-0.5"
                  >
                    <div className="flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-[var(--vc-danger)] shrink-0 mt-0.5" />
                      <div className="text-[10px] leading-snug">
                        <p className="font-semibold text-[var(--vc-danger)]">
                          {binding.error.message}
                        </p>
                        <p className="text-[var(--vc-text-muted)]">Tip: {binding.error.tip}</p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
