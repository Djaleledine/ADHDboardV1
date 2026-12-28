"use client";

import React, { useRef, useState } from "react";
import type { CheckpointMeta } from "@velocanvas/sync";
import { Clock, Database, History, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useFocusTrap } from "../hooks/useFocusTrap";

export type BoardCheckpoint = CheckpointMeta;

export interface TimeTravelModalProps {
  open: boolean;
  onClose: () => void;
  checkpoints: CheckpointMeta[];
  readOnly?: boolean;
  onSaveCheckpoint: (label: string) => void | Promise<void>;
  onRestoreCheckpoint: (checkpoint: CheckpointMeta) => void | Promise<void>;
  onDeleteCheckpoint: (id: string) => void | Promise<void>;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function TimeTravelModal({
  open,
  onClose,
  checkpoints,
  readOnly = false,
  onSaveCheckpoint,
  onRestoreCheckpoint,
  onDeleteCheckpoint,
}: TimeTravelModalProps) {
  const [label, setLabel] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useFocusTrap(open, dialogRef, onClose);

  if (!open) return null;

  const handleSave = () => {
    if (readOnly) return;
    const clean =
      label.trim() ||
      `Checkpoint ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    void onSaveCheckpoint(clean);
    setLabel("");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="time-travel-title"
        className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-slate-900/95 shadow-2xl overflow-hidden text-slate-100"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-violet-500/15 text-violet-400">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h2 id="time-travel-title" className="text-sm font-bold text-white">
                Time-Travel Checkpoints
              </h2>
              <p className="text-[11px] text-slate-400 flex items-center gap-1">
                <Database className="w-3 h-3 text-emerald-400" />
                Binary Yjs snapshots stored in IndexedDB (max 25 per room)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Time-Travel modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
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
                className="flex-1 bg-slate-950 border border-slate-800 focus:border-violet-500 rounded-xl px-3 py-2 text-xs text-white outline-none"
              />
              <button
                type="button"
                onClick={handleSave}
                aria-label="Save binary Yjs checkpoint"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-500 hover:bg-violet-400 text-slate-950 text-xs font-bold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Save
              </button>
            </div>
          ) : (
            <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300">
              Read-only view: checkpoint creation, restoration, and deletion are disabled.
            </div>
          )}

          <div className="max-h-[320px] overflow-y-auto space-y-2">
            {checkpoints.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 rounded-xl border border-dashed border-slate-800">
                No checkpoints yet. Save one above to capture an exact binary Yjs state.
              </div>
            ) : (
              checkpoints.map((cp) => (
                <div
                  key={cp.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/80 border border-slate-800"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">{cp.label}</div>
                    <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(cp.createdAt).toLocaleString()}
                      </span>
                      <span>
                        {cp.nodeCount} cards · {cp.edgeCount} arrows · {cp.strokeCount} strokes
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {formatBytes(cp.byteLength)}
                      </span>
                    </div>
                  </div>
                  {!readOnly && (
                    <div className="flex items-center gap-1.5 shrink-0">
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
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-[11px] font-semibold disabled:opacity-50"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Restore
                      </button>
                      <button
                        type="button"
                        disabled={busyId === cp.id}
                        aria-label={`Delete checkpoint ${cp.label}`}
                        onClick={() => void onDeleteCheckpoint(cp.id)}
                        title="Delete checkpoint"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
