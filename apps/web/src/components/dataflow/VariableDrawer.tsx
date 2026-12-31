"use client";

import React, { useMemo, useState } from "react";
import { Plus, Trash2, Variable, X } from "lucide-react";
import { formatNumberCompact, sanitizeVariableName } from "../../dataflow/errors";
import { useTransfer } from "./TransferContext";

export interface VariableDrawerProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Floating drawer listing all named `BoardVariable` entries on the canvas with
 * inline two-way numeric editing, unit pills, source card badges, and creation/removal.
 */
export function VariableDrawer({ open, onClose }: VariableDrawerProps) {
  const {
    nodes,
    variables,
    updateVariable,
    deleteVariable,
    readOnly = false,
  } = useTransfer();

  const [newName, setNewName] = useState("");
  const [newValue, setNewValue] = useState("0");

  const nodeById = useMemo(() => {
    const map = new Map<string, string>();
    for (const node of nodes) {
      map.set(node.id, node.title || node.type);
    }
    return map;
  }, [nodes]);

  const sortedVariables = useMemo(
    () => Object.values(variables).sort((a, b) => a.name.localeCompare(b.name)),
    [variables]
  );

  if (!open) return null;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    const clean = sanitizeVariableName(newName);
    const num = Number(newValue);
    if (!clean || !Number.isFinite(num)) return;
    updateVariable(clean, num);
    setNewName("");
    setNewValue("0");
  };

  return (
    <aside
      aria-label="Board variables drawer"
      data-wheel-trap="true"
      className="fixed right-3 top-[calc(var(--vc-topbar-h,64px)+0.75rem)] bottom-16 z-[var(--vc-z-drawer)] w-80 max-w-[calc(100vw-24px)] rounded-2xl border border-[var(--vc-border-strong)] bg-[var(--vc-surface-popover)] text-[var(--vc-text)] shadow-[var(--vc-shadow-popover)] backdrop-blur-xl flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            style={{ backgroundColor: "color-mix(in srgb, var(--vc-accent) 15%, transparent)" }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-[var(--vc-accent)]"
          >
            <Variable className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold truncate">Board Variables</p>
            <p className="text-[10px] text-[var(--vc-text-muted)]">
              {sortedVariables.length} live value{sortedVariables.length === 1 ? "" : "s"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close variables drawer"
          className="p-1 rounded-lg text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)]"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Add Variable Form */}
      {!readOnly && (
        <form
          onSubmit={handleAdd}
          className="px-3 py-2.5 border-b border-[var(--vc-border)] bg-[var(--vc-surface)] flex items-center gap-1.5 shrink-0"
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="name"
            aria-label="New variable name"
            className="flex-1 min-w-0 rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2 py-1 text-xs font-mono text-[var(--vc-text)] focus:outline-none focus:ring-1 focus:ring-[var(--vc-focus-ring)]"
          />
          <input
            type="number"
            step="any"
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
            aria-label="New variable value"
            className="w-20 rounded-lg border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2 py-1 text-right text-xs font-mono text-[var(--vc-text)] focus:outline-none focus:ring-1 focus:ring-[var(--vc-focus-ring)]"
          />
          <button
            type="submit"
            disabled={!newName.trim()}
            aria-label="Add variable"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] hover:opacity-90 disabled:opacity-40 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </form>
      )}

      {/* Variable List */}
      <div
        data-wheel-trap="true"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 space-y-2"
      >
        {sortedVariables.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--vc-border)] p-4 text-center space-y-1">
            <p className="text-xs font-medium">No variables yet</p>
            <p className="text-[11px] text-[var(--vc-text-muted)]">
              Create one above or enable &ldquo;Save as named variable&rdquo; when sending data
              via an arrow. Use <code className="font-mono">{`{{name}}`}</code> in notes,
              tables, and formulas.
            </p>
          </div>
        ) : (
          sortedVariables.map((variable) => {
            const sourceLabel = variable.sourceNodeId
              ? nodeById.get(variable.sourceNodeId) ?? "Unlinked card"
              : "Manual";
            return (
              <div
                key={variable.name}
                className="rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface)] p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono text-xs font-semibold text-[var(--vc-accent)] truncate">
                      {`{{${variable.name}}}`}
                    </span>
                    {variable.unit && (
                      <span className="shrink-0 rounded-full border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-1.5 py-0.5 text-[9px] font-medium text-[var(--vc-text-muted)]">
                        {variable.unit}
                      </span>
                    )}
                  </div>
                  {!readOnly && deleteVariable && (
                    <button
                      type="button"
                      onClick={() => deleteVariable(variable.name)}
                      aria-label={`Delete variable ${variable.name}`}
                      title="Delete variable"
                      className="p-1 rounded-md text-[var(--vc-text-muted)] hover:text-[var(--vc-danger)] hover:bg-[var(--vc-surface-hover)]"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] px-2 py-0.5 rounded-full border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text-muted)] truncate max-w-[140px]">
                    {sourceLabel}
                  </span>
                  {readOnly ? (
                    <span className="text-xs font-mono font-semibold">
                      {formatNumberCompact(variable.value)}
                    </span>
                  ) : (
                    <input
                      type="number"
                      step="any"
                      value={variable.value}
                      onChange={(e) => {
                        const num = Number(e.target.value);
                        if (Number.isFinite(num)) {
                          updateVariable(variable.name, num);
                        }
                      }}
                      aria-label={`Value for ${variable.name}`}
                      className="w-24 rounded-lg border border-[var(--vc-border-strong)] bg-[var(--vc-surface-elevated)] px-2 py-1 text-right text-xs font-mono text-[var(--vc-text)] focus:outline-none focus:ring-1 focus:ring-[var(--vc-focus-ring)]"
                    />
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
