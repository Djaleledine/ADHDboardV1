"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  IndexedDBCheckpointStore,
  VeloCanvasDoc,
  type CheckpointMeta,
} from "@velocanvas/sync";
import {
  Clock,
  Database,
  GitCompare,
  History,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import {
  computeCheckpointVisualDiff,
  type CheckpointVisualDiff,
  type DiffableNode,
} from "../canvas/time-travel-diff";
import { useFocusTrap } from "../hooks/useFocusTrap";

export type BoardCheckpoint = CheckpointMeta;

export interface TimeTravelModalProps {
  open: boolean;
  onClose: () => void;
  checkpoints: CheckpointMeta[];
  readOnly?: boolean;
  currentNodes?: readonly DiffableNode[];
  onLoadCheckpointNodes?: (checkpointId: string) => Promise<DiffableNode[] | null>;
  onSaveCheckpoint: (label: string) => void | Promise<void>;
  onRestoreCheckpoint: (checkpoint: CheckpointMeta) => void | Promise<void>;
  onDeleteCheckpoint: (id: string) => void | Promise<void>;
}

interface DiffViewState {
  targetId: string;
  baselineLabel: string;
  diff: CheckpointVisualDiff;
  nodeLabels: Map<string, string>;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function decodeNodesFromSnapshot(bytes: Uint8Array, roomId: string): DiffableNode[] {
  const temp = new VeloCanvasDoc(roomId);
  try {
    temp.applyUpdate(bytes, "diff");
    const snap = temp.getSnapshot();
    return snap.nodes.map((node) => ({ ...(node as unknown as DiffableNode) }));
  } finally {
    temp.destroy();
  }
}

function buildNodeLabelMap(
  snapA: readonly DiffableNode[],
  snapB: readonly DiffableNode[]
): Map<string, string> {
  const labels = new Map<string, string>();
  const register = (list: readonly DiffableNode[]) => {
    for (const n of list) {
      const title =
        (typeof n.title === "string" && n.title.trim()) ||
        (typeof n.text === "string" && n.text.trim().slice(0, 48)) ||
        (typeof n.caption === "string" && n.caption.trim().slice(0, 48)) ||
        n.id;
      const typeLabel = typeof n.type === "string" && n.type ? ` (${n.type})` : "";
      labels.set(n.id, `${title}${typeLabel}`);
    }
  };
  register(snapA);
  register(snapB);
  return labels;
}

export function TimeTravelModal({
  open,
  onClose,
  checkpoints,
  readOnly = false,
  currentNodes,
  onLoadCheckpointNodes,
  onSaveCheckpoint,
  onRestoreCheckpoint,
  onDeleteCheckpoint,
}: TimeTravelModalProps) {
  const [label, setLabel] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [diffLoadingId, setDiffLoadingId] = useState<string | null>(null);
  const [diffError, setDiffError] = useState<string | null>(null);
  const [diffView, setDiffView] = useState<DiffViewState | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const storeRef = useRef<IndexedDBCheckpointStore | null>(null);

  useFocusTrap(open, dialogRef, onClose);

  useEffect(() => {
    if (!open) {
      setDiffView(null);
      setDiffError(null);
      setDiffLoadingId(null);
    }
  }, [open]);

  const loadCheckpointNodes = useCallback(
    async (cp: CheckpointMeta): Promise<DiffableNode[] | null> => {
      if (onLoadCheckpointNodes) {
        return onLoadCheckpointNodes(cp.id);
      }
      if (!storeRef.current) {
        storeRef.current = new IndexedDBCheckpointStore();
      }
      const bytes = await storeRef.current.loadBinary(cp.id);
      if (!bytes) return null;
      return decodeNodesFromSnapshot(bytes, cp.roomId);
    },
    [onLoadCheckpointNodes]
  );

  const handleToggleVisualDiff = useCallback(
    async (cp: CheckpointMeta, idx: number) => {
      if (diffView?.targetId === cp.id) {
        setDiffView(null);
        setDiffError(null);
        return;
      }

      setDiffError(null);
      setDiffLoadingId(cp.id);
      try {
        const checkpointNodes = await loadCheckpointNodes(cp);
        if (!checkpointNodes) {
          setDiffError(`Could not load binary snapshot for "${cp.label}".`);
          return;
        }

        let baselineNodes: readonly DiffableNode[] | null = null;
        let baselineLabel = "Current board";

        if (currentNodes) {
          baselineNodes = currentNodes;
        } else {
          // Compare against the newer checkpoint (list is newest-first), or the next older one.
          const compareCp = checkpoints[idx === 0 ? 1 : 0];
          if (compareCp && compareCp.id !== cp.id) {
            const loaded = await loadCheckpointNodes(compareCp);
            if (loaded) {
              baselineNodes = loaded;
              baselineLabel = compareCp.label;
            }
          }
        }

        if (!baselineNodes) {
          setDiffView(null);
          setDiffError(
            "Save a second checkpoint (or open on a live board) to compare changes."
          );
          return;
        }

        const diff = computeCheckpointVisualDiff(checkpointNodes, baselineNodes);
        const nodeLabels = buildNodeLabelMap(checkpointNodes, baselineNodes);
        setDiffView({
          targetId: cp.id,
          baselineLabel,
          diff,
          nodeLabels,
        });
      } catch (err) {
        setDiffError(
          err instanceof Error ? err.message : "Failed to compute visual diff."
        );
      } finally {
        setDiffLoadingId(null);
      }
    },
    [checkpoints, currentNodes, diffView?.targetId, loadCheckpointNodes]
  );

  if (!open) return null;

  const handleSave = () => {
    if (readOnly) return;
    const clean =
      label.trim() ||
      `Checkpoint ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    void onSaveCheckpoint(clean);
    setLabel("");
  };

  const activeDiffTarget = diffView
    ? checkpoints.find((c) => c.id === diffView.targetId) ?? null
    : null;

  return (
    <div
      data-wheel-trap="true"
      className="fixed inset-0 z-[var(--vc-z-modal)] flex items-center justify-center p-4"
    >
      <button
        type="button"
        aria-label="Close Time-Travel modal backdrop"
        tabIndex={-1}
        onClick={onClose}
        className="fixed inset-0 bg-black/60 backdrop-blur-sm cursor-default"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="time-travel-title"
        className="relative z-10 w-full max-w-xl rounded-2xl border os-popover shadow-2xl overflow-hidden os-text-primary max-h-[85vh] flex flex-col"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--vc-border)]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-violet-500/15 text-violet-400">
              <History className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="time-travel-title" className="text-sm font-bold os-text-primary">
                Version history
              </h2>
              <p className="text-[11px] os-text-muted flex items-center gap-1">
                <Database className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                Binary Yjs snapshots stored in IndexedDB (max 25 per room)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Time-Travel modal"
            className="p-1.5 rounded-lg os-text-muted hover:text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div data-wheel-trap="true" className="p-5 space-y-4 overflow-y-auto overscroll-contain">
          {!readOnly ? (
            <div className="flex items-center gap-2">
              <input
                type="text"
                aria-label="Checkpoint label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSave();
                }}
                placeholder="Checkpoint name (e.g. Before refactor)..."
                className="flex-1 bg-[var(--vc-surface)] border border-[var(--vc-border)] focus:border-violet-500 rounded-xl px-3 py-2 text-xs os-text-primary outline-none"
              />
              <button
                type="button"
                onClick={handleSave}
                aria-label="Save binary Yjs checkpoint"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-500 hover:bg-violet-400 text-slate-950 text-xs font-bold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Save
              </button>
            </div>
          ) : (
            <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-400">
              Read-only view: checkpoint creation, restoration, and deletion are disabled.
            </div>
          )}

          {diffError && (
            <div
              role="status"
              className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-400"
            >
              {diffError}
            </div>
          )}

          <div
            data-wheel-trap="true"
            className="max-h-[260px] overflow-y-auto overscroll-contain space-y-2"
          >
            {checkpoints.length === 0 ? (
              <div className="py-10 text-center text-xs os-text-muted rounded-xl border border-dashed border-[var(--vc-border)]">
                No checkpoints yet. Save one above to capture a snapshot of this board.
              </div>
            ) : (
              checkpoints.map((cp, idx) => {
                const isDiffActive = diffView?.targetId === cp.id;
                return (
                  <div
                    key={cp.id}
                    style={
                      isDiffActive
                        ? { borderColor: "color-mix(in srgb, var(--vc-accent) 60%, transparent)" }
                        : undefined
                    }
                    className={`flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--vc-surface-elevated)] border ${
                      isDiffActive ? "" : "border-[var(--vc-border)]"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold os-text-primary truncate">{cp.label}</div>
                      <div className="text-[11px] os-text-muted flex items-center gap-2 mt-0.5 flex-wrap">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {new Date(cp.createdAt).toLocaleString()}
                        </span>
                        <span>
                          {cp.nodeCount} cards · {cp.edgeCount} arrows · {cp.strokeCount} strokes
                        </span>
                        <span className="font-mono text-[10px] os-text-muted">
                          {formatBytes(cp.byteLength)}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-pressed={isDiffActive}
                        disabled={diffLoadingId === cp.id}
                        aria-label={`Visual diff for checkpoint ${cp.label}`}
                        onClick={() => void handleToggleVisualDiff(cp, idx)}
                        style={
                          isDiffActive
                            ? {
                                backgroundColor: "color-mix(in srgb, var(--vc-accent) 16%, transparent)",
                                borderColor: "color-mix(in srgb, var(--vc-accent) 60%, transparent)",
                              }
                            : undefined
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors disabled:opacity-50 ${
                          isDiffActive ? "text-[var(--vc-accent)]" : "os-surface-btn"
                        }`}
                      >
                        <GitCompare className="w-3 h-3" aria-hidden="true" />
                        Visual Diff
                      </button>
                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            disabled={busyId === cp.id}
                            aria-label={`Restore checkpoint ${cp.label}`}
                            onClick={async () => {
                              setBusyId(cp.id);
                              try {
                                await onRestoreCheckpoint(cp);
                                onClose();
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-[var(--vc-accent)] text-[11px] font-semibold disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                            Restore
                          </button>
                          <button
                            type="button"
                            disabled={busyId === cp.id}
                            aria-label={`Delete checkpoint ${cp.label}`}
                            onClick={() => {
                              if (diffView?.targetId === cp.id) {
                                setDiffView(null);
                              }
                              void onDeleteCheckpoint(cp.id);
                            }}
                            title="Delete checkpoint"
                            className="p-1.5 rounded-lg os-text-muted hover:text-[var(--vc-danger)] hover:bg-[var(--vc-surface-hover)] disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {diffView && activeDiffTarget && (
            <section
              aria-label="Visual diff panel"
              data-testid="time-travel-diff-panel"
              className="rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold os-text-primary">
                  Visual Diff: <span className="text-violet-400">{activeDiffTarget.label}</span>{" "}
                  <span className="os-text-muted font-normal">→</span>{" "}
                  <span className="text-[var(--vc-accent)]">{diffView.baselineLabel}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setDiffView(null)}
                  className="text-[11px] os-text-muted hover:text-[var(--vc-text)]"
                >
                  Hide diff
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                <span className="rounded-full px-2 py-0.5 bg-emerald-500/20 border border-emerald-400/40 text-emerald-400">
                  +{diffView.diff.summary.added} Added
                </span>
                <span className="rounded-full px-2 py-0.5 bg-sky-500/20 border border-sky-400/40 text-[var(--vc-accent)]">
                  ~{diffView.diff.summary.moved} Moved
                </span>
                <span className="rounded-full px-2 py-0.5 bg-rose-500/20 border border-rose-400/40 text-rose-400">
                  -{diffView.diff.summary.deleted} Deleted
                </span>
                {diffView.diff.summary.modified > 0 && (
                  <span className="rounded-full px-2 py-0.5 bg-amber-500/20 border border-amber-400/40 text-amber-400">
                    {diffView.diff.summary.modified} Modified
                  </span>
                )}
                <span className="rounded-full px-2 py-0.5 bg-[var(--vc-surface-hover)] os-text-muted">
                  {diffView.diff.summary.unchanged} Unchanged
                </span>
              </div>

              {diffView.diff.addedIds.length === 0 &&
              diffView.diff.moved.length === 0 &&
              diffView.diff.deletedIds.length === 0 &&
              diffView.diff.modifiedIds.length === 0 ? (
                <p className="text-[11px] os-text-muted">
                  Identical node layout and content between these snapshots.
                </p>
              ) : (
                <ul
                  data-wheel-trap="true"
                  className="max-h-[140px] overflow-y-auto overscroll-contain space-y-1 text-[11px]"
                >
                  {diffView.diff.addedIds.map((id) => (
                    <li
                      key={`added-${id}`}
                      className="flex items-center justify-between gap-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 text-emerald-400"
                    >
                      <span className="truncate">{diffView.nodeLabels.get(id) ?? id}</span>
                      <span className="shrink-0 text-[10px] font-bold uppercase">
                        Added
                      </span>
                    </li>
                  ))}
                  {diffView.diff.moved.map((delta) => (
                    <li
                      key={`moved-${delta.id}`}
                      className="flex items-center justify-between gap-2 rounded-lg bg-sky-500/10 border border-sky-500/25 px-2.5 py-1 text-[var(--vc-accent)]"
                    >
                      <span className="truncate">
                        {diffView.nodeLabels.get(delta.id) ?? delta.id}
                      </span>
                      <span className="shrink-0 font-mono text-[10px]">
                        Moved ({Math.round(delta.fromX)},{Math.round(delta.fromY)}) → (
                        {Math.round(delta.toX)},{Math.round(delta.toY)})
                      </span>
                    </li>
                  ))}
                  {diffView.diff.modifiedIds.map((id) => (
                    <li
                      key={`mod-${id}`}
                      className="flex items-center justify-between gap-2 rounded-lg bg-amber-500/10 border border-amber-500/25 px-2.5 py-1 text-amber-400"
                    >
                      <span className="truncate">{diffView.nodeLabels.get(id) ?? id}</span>
                      <span className="shrink-0 text-[10px] font-bold uppercase">
                        Modified
                      </span>
                    </li>
                  ))}
                  {diffView.diff.deletedIds.map((id) => (
                    <li
                      key={`del-${id}`}
                      className="flex items-center justify-between gap-2 rounded-lg bg-rose-500/10 border border-rose-500/25 px-2.5 py-1 text-rose-400"
                    >
                      <span className="truncate">{diffView.nodeLabels.get(id) ?? id}</span>
                      <span className="shrink-0 text-[10px] font-bold uppercase">
                        Deleted
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
