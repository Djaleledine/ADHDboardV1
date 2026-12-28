"use client";

import React, { useRef } from "react";
import { Award, Flame, Sparkles, Trophy, X } from "lucide-react";
import type { GamificationState } from "../workers/spatial-client";
import { useFocusTrap } from "../hooks/useFocusTrap";

export interface QuestHudModalProps {
  open: boolean;
  onClose: () => void;
  gamification: GamificationState;
  theme: "dark" | "light";
}

export function QuestHudModal({ open, onClose, gamification, theme }: QuestHudModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(open, dialogRef, onClose);

  if (!open) return null;

  const isLight = theme === "light";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quest-hud-title"
        className={`w-full max-w-lg rounded-3xl border shadow-2xl overflow-hidden vc-animate-pop ${
          isLight
            ? "bg-white/95 border-slate-200 text-slate-900"
            : "bg-slate-900/95 border-slate-700/80 text-slate-100"
        }`}
      >
        <div
          className={`flex items-center justify-between px-6 py-4 border-b ${
            isLight ? "border-slate-200 bg-slate-50/80" : "border-slate-800 bg-slate-950/50"
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-slate-950 shadow-md">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h2 id="quest-hud-title" className="text-sm font-bold">
                Level {gamification.level} · {gamification.rank_title}
              </h2>
              <p className={`text-xs ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                WASM Focus Engine · {gamification.total_xp} Total XP (Opt-In)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close WASM Focus XP HUD"
            className={`p-1.5 rounded-xl transition-colors ${
              isLight
                ? "text-slate-500 hover:bg-slate-200"
                : "text-slate-400 hover:bg-slate-800 hover:text-white"
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div
            className={`rounded-2xl p-4 border space-y-3 ${
              isLight ? "bg-slate-50 border-slate-200" : "bg-slate-950/70 border-slate-800"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Sparkles className="w-4 h-4 text-sky-400" />
                Next Level Progress
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-orange-500/15 text-orange-400">
                <Flame className="w-3.5 h-3.5" />
                {gamification.combo_multiplier.toFixed(2)}x Combo
              </span>
            </div>

            <div
              role="progressbar"
              aria-valuenow={Math.round(gamification.progress_pct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="XP progress to next level"
              className={`h-3 rounded-full overflow-hidden ${isLight ? "bg-slate-200" : "bg-slate-800"}`}
            >
              <div
                className="h-full bg-gradient-to-r from-sky-400 via-violet-500 to-amber-400 transition-all duration-500"
                style={{ width: `${Math.round(gamification.progress_pct)}%` }}
              />
            </div>

            <div
              className={`flex items-center justify-between text-[11px] font-mono ${
                isLight ? "text-slate-500" : "text-slate-400"
              }`}
            >
              <span>
                {gamification.xp_in_level} / {gamification.xp_for_next_level} XP
              </span>
              <span>
                {Math.round(gamification.progress_pct)}% to Lv.{gamification.level + 1}
              </span>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                <Award className="w-3.5 h-3.5 text-violet-400" />
                Achievements ({gamification.unlocked_count}/{gamification.badges.length})
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {gamification.badges.map((b) => (
                <div
                  key={b.id}
                  className={`rounded-2xl p-3.5 border transition-all ${
                    b.unlocked
                      ? isLight
                        ? "bg-emerald-50/70 border-emerald-200"
                        : "bg-emerald-500/10 border-emerald-500/30"
                      : isLight
                        ? "bg-slate-50 border-slate-200 opacity-55"
                        : "bg-slate-950/50 border-slate-800 opacity-55"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-lg" aria-hidden="true">
                      {b.icon}
                    </span>
                    <span className="text-xs font-bold truncate">{b.title}</span>
                  </div>
                  <p
                    className={`text-[11px] mt-1 leading-snug ${
                      isLight ? "text-slate-600" : "text-slate-400"
                    }`}
                  >
                    {b.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
