"use client";

import React, { useState } from "react";
import { Clock, History, Plus, RotateCcw, Trash2, X } from "lucide-react";
import type { BoardSnapshot } from "@velocanvas/sync";

export interface BoardCheckpoint {
  id: string;
  label: string;
  createdAt: number;
  nodeCount: number;
  edgeCount: number;
  snapshot: BoardSnapshot;
}

interface TimeTravelModalProps {
  open: boolean;
  onClose: () => void;
  checkpoints: BoardCheckpoint[];
  onSaveCheckpoint: (label: string) => void;
  onRestoreCheckpoint: (checkpoint: BoardCheckpoint) => void;
  onDeleteCheckpoint: (id: string) => void;
}

export function TimeTravelModal({
  open,
  onClose,
  checkpoints,
  onSaveCheckpoint,
  onRestoreCheckpoint,
  onDeleteCheckpoint,
}: TimeTravelModalProps) {
  const [label, setLabel] = useState("");

  if (!open) return null;

  const handleSave = () => {
    const clean = label.trim() || `Checkpoint ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    onSaveCheckpoint(clean);
    setLabel("");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-slate-900/95 shadow-2xl overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-violet-500/15 text-violet-400">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Time-Travel Checkpoints</h2>
              <p className="text-[11px] text-slate-400">
                Save &amp; restore full board snapshots instantly (stored locally per room)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <input
              type="text"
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-500 hover:bg-violet-400 text-slate-950 text-xs font-bold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Save
            </button>
          </div>

          <div className="max-h-[300px] overflow-y-auto space-y-2">
            {checkpoints.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 rounded-xl border border-dashed border-slate-800">
                No checkpoints yet. Save one above — or run DAG Organize / Overlap Resolve to auto-save.
              </div>
            ) : (
              checkpoints.map((cp) => (
                <div
                  key={cp.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/80 border border-slate-800"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">{cp.label}</div>
                    <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(cp.createdAt).toLocaleString()}
                      </span>
                      <span>
                        {cp.nodeCount} cards · {cp.edgeCount} arrows
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onRestoreCheckpoint(cp);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-[11px] font-semibold"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCheckpoint(cp.id)}
                      title="Delete checkpoint"
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
