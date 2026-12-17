"use client";

import React, { useEffect, useState } from "react";
import { Brain, Pause, Play, RotateCcw, X } from "lucide-react";

interface HyperfocusOverlayProps {
  active: boolean;
  focusTitle: string | null;
  onExit: () => void;
}

export function HyperfocusOverlay({ active, focusTitle, onExit }: HyperfocusOverlayProps) {
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(true);

  useEffect(() => {
    if (!active || !running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [active, running]);

  if (!active) return null;

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2 rounded-2xl border border-violet-500/40 bg-slate-950/95 backdrop-blur-xl shadow-2xl text-slate-100">
      <div className="flex items-center gap-2">
        <Brain className="w-4 h-4 text-violet-400" />
        <span className="text-xs font-bold text-violet-300">HYPERFOCUS</span>
      </div>

      <span className="text-xs text-slate-300 max-w-[180px] truncate border-l border-slate-800 pl-3">
        {focusTitle ?? "Single-task mode · Distractions hidden"}
      </span>

      <div className="flex items-center gap-1.5 border-l border-slate-800 pl-3">
        <span className="font-mono text-sm font-bold text-emerald-400">
          {mins}:{secs}
        </span>
        <button
          type="button"
          onClick={() => setRunning((r) => !r)}
          title={running ? "Pause sprint" : "Resume sprint"}
          className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
        >
          {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => {
            setSecondsLeft(25 * 60);
            setRunning(false);
          }}
          title="Reset 25m timer"
          className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      <button
        type="button"
        onClick={onExit}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 text-xs font-semibold"
      >
        <X className="w-3.5 h-3.5" />
        Exit
      </button>
    </div>
  );
}
