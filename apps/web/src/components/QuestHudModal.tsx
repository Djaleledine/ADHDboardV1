"use client";

import React, { useRef } from "react";
import { Award, Flame, Sparkles, Trophy, X } from "lucide-react";
import type { GamificationState } from "../workers/spatial-client";
import { useFocusTrap } from "../hooks/useFocusTrap";

export interface QuestHudModalProps {
  open: boolean;
  onClose: () => void;
  gamification: GamificationState;
  theme?: "dark" | "light" | "amoled";
}

export function QuestHudModal({ open, onClose, gamification }: QuestHudModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(open, dialogRef, onClose);

  if (!open) return null;

  return (
    <div
      data-wheel-trap="true"
      className="fixed inset-0 z-[var(--vc-z-modal)] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quest-hud-title"
        className="w-full max-w-lg rounded-3xl border os-popover shadow-2xl overflow-hidden vc-animate-pop max-h-[85vh] flex flex-col"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--vc-border)] bg-[var(--vc-surface-elevated)]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-slate-950 shadow-md">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h2 id="quest-hud-title" className="text-sm font-bold os-text-primary">
                Level {gamification.level} · {gamification.rank_title}
              </h2>
              <p className="text-xs os-text-muted">
                WASM Focus Engine · {gamification.total_xp} Total XP (Opt-In)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close WASM Focus XP HUD"
            className="p-1.5 rounded-xl transition-colors os-text-muted hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div data-wheel-trap="true" className="p-6 space-y-6 overflow-y-auto overscroll-contain">
          <div className="rounded-2xl p-4 border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold os-text-primary">
                <Sparkles className="w-4 h-4 text-[var(--vc-accent)]" />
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
              className="h-3 rounded-full overflow-hidden bg-[var(--vc-surface-hover)]"
            >
              <div
                className="h-full bg-gradient-to-r from-sky-400 via-violet-500 to-amber-400 transition-all duration-500"
                style={{ width: `${Math.round(gamification.progress_pct)}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono os-text-muted">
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
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider os-text-muted">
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
                      ? "bg-emerald-500/10 border-emerald-500/30"
                      : "bg-[var(--vc-surface-elevated)] border-[var(--vc-border)] opacity-55"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-lg" aria-hidden="true">
                      {b.icon}
                    </span>
                    <span className="text-xs font-bold truncate os-text-primary">{b.title}</span>
                  </div>
                  <p className="text-[11px] mt-1 leading-snug os-text-muted">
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
