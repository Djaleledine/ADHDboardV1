"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Copy,
  MoveRight,
  Sparkles,
  Variable,
  X,
} from "lucide-react";
import {
  checkTransferCompatibility,
  getNodeDisplayLabel,
  getSelectionDisplayValue,
} from "../../dataflow/adapters";
import {
  extractFirstNumber,
  formatNumberCompact,
  sanitizeVariableName,
} from "../../dataflow/errors";
import type { TransferActionMode, TransferCompatibility } from "../../dataflow/types";
import { useTransfer } from "./TransferContext";

const POPOVER_WIDTH = 360;
const POPOVER_ESTIMATED_HEIGHT = 440;

const MODE_OPTIONS: Array<{
  id: TransferActionMode;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "one-way", label: "Live Link (→)", shortDesc: "Source updates target automatically", icon: ArrowRight },
  { id: "two-way", label: "Two-Way (↔)", shortDesc: "Changes sync in both directions", icon: ArrowLeftRight },
  { id: "copy", label: "Copy", shortDesc: "One-time snapshot, no live link", icon: Copy },
  { id: "move", label: "Move", shortDesc: "Transfer and remove from source", icon: MoveRight },
];

function qualityBadgeClasses(quality: TransferCompatibility["quality"]): string {
  switch (quality) {
    case "lossless":
      return "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/35";
    case "mapped":
      return "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35";
    case "variable":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35";
    case "error":
      return "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35";
  }
}

function qualityLabel(quality: TransferCompatibility["quality"]): string {
  switch (quality) {
    case "lossless":
      return "Lossless";
    case "mapped":
      return "Auto-mapped";
    case "variable":
      return "Variable";
    case "error":
      return "Incompatible";
  }
}

/**
 * Anchored popover for sending any selected card payload along one or more outgoing arrows,
 * optionally saving numeric payloads as named board variables with inline error diagnostics.
 */
export function SendViaArrowPopover() {
  const {
    activeSelection,
    anchor,
    closeSendPopover,
    nodes,
    outgoingEdgesFor,
    executeTransfer,
    onRequestDrawArrow,
  } = useTransfer();

  const [extractedNumberOverride, setExtractedNumberOverride] = useState<number | null>(null);
  const [saveAsVar, setSaveAsVar] = useState(false);
  const [varNameInput, setVarNameInput] = useState("");
  const [mode, setMode] = useState<TransferActionMode>("one-way");
  const [selectedEdgeIds, setSelectedEdgeIds] = useState<string[]>([]);
  const [submitErrors, setSubmitErrors] = useState<string[]>([]);

  const sourceNode = useMemo(
    () => (activeSelection ? nodes.find((n) => n.id === activeSelection.nodeId) ?? null : null),
    [activeSelection, nodes]
  );

  const outgoing = useMemo(
    () => (activeSelection ? outgoingEdgesFor(activeSelection.nodeId) : []),
    [activeSelection, outgoingEdgesFor]
  );
  const outgoingRef = React.useRef(outgoing);
  outgoingRef.current = outgoing;

  const effectiveSelection = useMemo(() => {
    if (!activeSelection) return null;
    if (extractedNumberOverride === null) return activeSelection;
    return {
      ...activeSelection,
      kind: "number" as const,
      numericValue: extractedNumberOverride,
      rawValue: extractedNumberOverride,
    };
  }, [activeSelection, extractedNumberOverride]);

  const detectedNumber = useMemo(() => {
    if (!effectiveSelection) return null;
    if (
      typeof effectiveSelection.numericValue === "number" &&
      Number.isFinite(effectiveSelection.numericValue)
    ) {
      return effectiveSelection.numericValue;
    }
    return extractFirstNumber(effectiveSelection.rawValue);
  }, [effectiveSelection]);

  // Reset local form state whenever a new selection opens
  useEffect(() => {
    if (!activeSelection) return;
    setExtractedNumberOverride(null);
    setSubmitErrors([]);
    const initialNum =
      typeof activeSelection.numericValue === "number" &&
      Number.isFinite(activeSelection.numericValue)
        ? activeSelection.numericValue
        : extractFirstNumber(activeSelection.rawValue);
    const shouldDefaultVar =
      activeSelection.kind === "number" ||
      activeSelection.kind === "variable" ||
      Boolean(activeSelection.suggestedVarName);
    setSaveAsVar(initialNum !== null && shouldDefaultVar);
    setVarNameInput(
      sanitizeVariableName(activeSelection.suggestedVarName || activeSelection.label || "value")
    );
    setMode("one-way");
    const currentOutgoing = outgoingRef.current;
    setSelectedEdgeIds(currentOutgoing.length === 1 ? [currentOutgoing[0]!.edge.id] : []);
  }, [activeSelection]);

  // Escape closes popover cleanly
  useEffect(() => {
    if (!activeSelection) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeSendPopover();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeSelection, closeSendPopover]);

  const destinationRows = useMemo(() => {
    if (!effectiveSelection || !sourceNode) return [];
    return outgoing.map(({ edge, targetNode }) => ({
      edge,
      targetNode,
      compat: checkTransferCompatibility(effectiveSelection, sourceNode, targetNode),
    }));
  }, [effectiveSelection, sourceNode, outgoing]);

  const selectedIncompatible = useMemo(
    () =>
      destinationRows.filter(
        (row) => selectedEdgeIds.includes(row.edge.id) && !row.compat.compatible
      ),
    [destinationRows, selectedEdgeIds]
  );

  const sanitizedVarName = useMemo(
    () => sanitizeVariableName(varNameInput || effectiveSelection?.label || "value"),
    [varNameInput, effectiveSelection]
  );

  if (!activeSelection || !effectiveSelection || !sourceNode) return null;

  // Clamp popover inside viewport bounds
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 720;
  const rawLeft = anchor ? anchor.x + 12 : Math.round((vw - POPOVER_WIDTH) / 2);
  const rawTop = anchor ? anchor.y + 12 : Math.round((vh - POPOVER_ESTIMATED_HEIGHT) / 2);
  const left = Math.max(12, Math.min(rawLeft, vw - POPOVER_WIDTH - 12));
  const top = Math.max(12, Math.min(rawTop, vh - POPOVER_ESTIMATED_HEIGHT - 12));

  const toggleEdge = (edgeId: string) => {
    setSelectedEdgeIds((prev) =>
      prev.includes(edgeId) ? prev.filter((id) => id !== edgeId) : [...prev, edgeId]
    );
  };

  const handleSend = () => {
    if (selectedEdgeIds.length === 0) return;
    const result = executeTransfer({
      selection: effectiveSelection,
      targetEdgeIds: selectedEdgeIds,
      mode,
      variableName: saveAsVar && detectedNumber !== null ? sanitizedVarName : undefined,
    });
    if (result.errors.length > 0) {
      setSubmitErrors(result.errors.map((e) => `${e.diagnostic.message} ${e.diagnostic.tip}`));
      return;
    }
    closeSendPopover();
  };

  const showExtractNumberQuickAction =
    extractedNumberOverride === null &&
    effectiveSelection.kind !== "number" &&
    detectedNumber !== null &&
    selectedIncompatible.some((r) => r.compat.diagnostic?.code === "NO_NUMERIC_VALUE");

  const activeModeMeta = MODE_OPTIONS.find((m) => m.id === mode)!;

  return (
    <div
      role="presentation"
      onPointerDown={(e) => {
        e.stopPropagation();
        closeSendPopover();
      }}
      className="fixed inset-0 z-[var(--vc-z-popover-backdrop)]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Send via arrow"
        data-wheel-trap="true"
        onPointerDown={(e) => e.stopPropagation()}
        style={{ left, top, width: POPOVER_WIDTH }}
        className="fixed z-[var(--vc-z-popover)] rounded-2xl border border-[var(--vc-border-strong)] bg-[var(--vc-surface-popover)] text-[var(--vc-text)] shadow-[var(--vc-shadow-popover)] backdrop-blur-xl flex flex-col max-h-[calc(100vh-24px)] overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[var(--vc-border)] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span
              style={{ backgroundColor: "color-mix(in srgb, var(--vc-accent) 15%, transparent)" }}
              className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-[var(--vc-accent)] shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs font-semibold truncate">Send via Arrow</span>
          </div>
          <button
            type="button"
            onClick={closeSendPopover}
            aria-label="Close send popover"
            className="p-1 rounded-lg text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)] transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div
          data-wheel-trap="true"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 space-y-3"
        >
          {/* Selected Payload Pill */}
          <div className="rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wider text-[var(--vc-text-muted)] font-medium">
                Payload · {effectiveSelection.kind}
              </p>
              <p className="text-xs font-medium truncate">
                {effectiveSelection.label}:{" "}
                <span className="text-[var(--vc-accent)]">
                  {getSelectionDisplayValue(effectiveSelection)}
                </span>
              </p>
            </div>
            {extractedNumberOverride !== null && (
              <button
                type="button"
                onClick={() => setExtractedNumberOverride(null)}
                className="text-[10px] px-2 py-0.5 rounded-full border border-[var(--vc-border)] text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] shrink-0"
              >
                Reset
              </button>
            )}
          </div>

          {/* Save as Named Variable */}
          {detectedNumber !== null && (
            <div className="rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface)] p-2.5 space-y-2">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                  <Variable className="w-3.5 h-3.5 text-[var(--vc-accent)]" />
                  Save as named variable
                </span>
                <input
                  type="checkbox"
                  checked={saveAsVar}
                  onChange={(e) => setSaveAsVar(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--vc-accent)] rounded"
                />
              </label>
              {saveAsVar && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={varNameInput}
                    onChange={(e) => setVarNameInput(e.target.value)}
                    aria-label="Variable name"
                    placeholder="variable_name"
                    className="flex-1 min-w-0 rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2.5 py-1.5 text-xs font-mono text-[var(--vc-text)] focus:outline-none focus:ring-2 focus:ring-[var(--vc-focus-ring)]"
                  />
                  <span
                    style={{
                      borderColor: "color-mix(in srgb, var(--vc-accent) 35%, transparent)",
                      backgroundColor: "color-mix(in srgb, var(--vc-accent) 10%, transparent)",
                    }}
                    className="shrink-0 rounded-lg border px-2 py-1 text-[10px] font-mono text-[var(--vc-accent)]"
                  >
                    {`{{${sanitizedVarName}}} = ${formatNumberCompact(detectedNumber)}`}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Multi-Arrow Destination Picker */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-[var(--vc-text-muted)]">
              Destination arrows ({destinationRows.length})
            </p>
            {destinationRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--vc-border-strong)] bg-[var(--vc-surface)] p-3 text-center space-y-2">
                <p className="text-xs text-[var(--vc-text-muted)]">
                  This card has no outgoing arrows yet.
                </p>
                {onRequestDrawArrow && (
                  <button
                    type="button"
                    onClick={() => {
                      onRequestDrawArrow(sourceNode.id);
                      closeSendPopover();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] px-3 py-1.5 text-xs font-semibold hover:opacity-90 transition-opacity"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                    Draw an arrow from this card first
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-1.5 max-h-44 overflow-y-auto overscroll-contain pr-0.5">
                {destinationRows.map(({ edge, targetNode, compat }) => {
                  const checked = selectedEdgeIds.includes(edge.id);
                  return (
                    <label
                      key={edge.id}
                      style={
                        checked
                          ? {
                              borderColor: "color-mix(in srgb, var(--vc-accent) 60%, transparent)",
                              backgroundColor: "color-mix(in srgb, var(--vc-accent) 10%, transparent)",
                            }
                          : undefined
                      }
                      className={`flex items-start gap-2.5 rounded-xl border px-2.5 py-2 cursor-pointer transition-colors ${
                        checked
                          ? ""
                          : "border-[var(--vc-border)] bg-[var(--vc-surface)] hover:bg-[var(--vc-surface-hover)]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleEdge(edge.id)}
                        className="mt-0.5 h-3.5 w-3.5 accent-[var(--vc-accent)] shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium truncate">
                            {getNodeDisplayLabel(targetNode)}
                          </span>
                          <span
                            className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${qualityBadgeClasses(
                              compat.quality
                            )}`}
                          >
                            {qualityLabel(compat.quality)}
                          </span>
                        </div>
                        <p className="text-[10px] text-[var(--vc-text-muted)] truncate">
                          {targetNode.type} · {compat.summary}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Transfer Mode Segmented Control */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-[var(--vc-text-muted)]">Transfer mode</p>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-1">
              {MODE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors ${
                      active
                        ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] shadow-sm"
                        : "text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)]"
                    }`}
                  >
                    <Icon className="w-3 h-3 shrink-0" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] text-[var(--vc-text-muted)]">{activeModeMeta.shortDesc}</p>
          </div>

          {/* Inline Error & Tip Panel */}
          {(selectedIncompatible.length > 0 || submitErrors.length > 0) && (
            <div
              role="alert"
              style={{
                borderColor: "color-mix(in srgb, var(--vc-danger) 45%, transparent)",
                backgroundColor: "color-mix(in srgb, var(--vc-danger) 10%, transparent)",
              }}
              className="rounded-xl border p-2.5 space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-[var(--vc-danger)] shrink-0 mt-0.5" />
                <div className="space-y-1 text-[11px] leading-snug">
                  {selectedIncompatible.map(({ edge, compat }) => (
                    <div key={edge.id}>
                      <p className="font-semibold text-[var(--vc-danger)]">
                        {compat.diagnostic?.message ?? compat.summary}
                      </p>
                      {compat.diagnostic?.tip && (
                        <p className="text-[var(--vc-text-muted)]">Tip: {compat.diagnostic.tip}</p>
                      )}
                    </div>
                  ))}
                  {submitErrors.map((msg, idx) => (
                    <p key={idx} className="text-[var(--vc-danger)]">
                      {msg}
                    </p>
                  ))}
                </div>
              </div>
              {showExtractNumberQuickAction && detectedNumber !== null && (
                <button
                  type="button"
                  onClick={() => setExtractedNumberOverride(detectedNumber)}
                  style={{
                    borderColor: "color-mix(in srgb, var(--vc-warning) 50%, transparent)",
                    backgroundColor: "color-mix(in srgb, var(--vc-warning) 15%, transparent)",
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium text-[var(--vc-text)] hover:opacity-90"
                >
                  Extract number {formatNumberCompact(detectedNumber)}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 px-3.5 py-2.5 border-t border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] shrink-0">
          <button
            type="button"
            onClick={closeSendPopover}
            className="px-3 py-1.5 rounded-lg text-xs text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSend}
            disabled={selectedEdgeIds.length === 0 || selectedIncompatible.length > 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xs font-semibold hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity"
          >
            Send{selectedEdgeIds.length > 1 ? ` (${selectedEdgeIds.length})` : ""}
          </button>
        </div>
      </div>
    </div>
  );
}
