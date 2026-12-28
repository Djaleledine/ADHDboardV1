"use client";

import React from "react";
import { Brain, Briefcase, Video, Zap } from "lucide-react";
import type { WorkspaceMode } from "../../stores/useModeStore";

export interface ModeSwitcherBarProps {
  activeMode: WorkspaceMode;
  isLowPower: boolean;
  onChangeMode: (mode: WorkspaceMode) => void;
  onToggleLowPower: () => void;
}

const MODE_OPTIONS = [
  { id: "corporate", label: "Clean", title: "Corporate Clean Mode", icon: Briefcase },
  { id: "focus", label: "Focus", title: "Focus / ADHD Mode", icon: Brain },
  { id: "meeting", label: "Meeting", title: "Meeting Co-Pilot Mode", icon: Video },
] as const;

export function ModeSwitcherBar({
  activeMode,
  isLowPower,
  onChangeMode,
  onToggleLowPower,
}: ModeSwitcherBarProps) {
  return (
    <>
      <div
        role="group"
        aria-label="Workspace mode"
        className="flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-950/60 border border-slate-800/80"
      >
        {MODE_OPTIONS.map(({ id, label, title, icon: Icon }) => {
          const active = activeMode === id;
          return (
            <button
              key={id}
              type="button"
              data-testid={`mode-${id}`}
              aria-pressed={active}
              aria-label={title}
              title={`${title} (Cmd+Shift+M)`}
              onClick={() => onChangeMode(id)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                active
                  ? id === "focus"
                    ? "bg-violet-500 text-slate-950"
                    : id === "meeting"
                      ? "bg-emerald-500 text-slate-950"
                      : "bg-sky-500 text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Icon className="w-3 h-3" aria-hidden="true" />
              <span className="hidden lg:inline">{label}</span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        data-testid="toggle-low-power"
        aria-pressed={isLowPower}
        aria-label="Toggle Low-Power mode"
        title="Low-Power Mode (caps DPR to 1.0, disables blur & heavy animations)"
        onClick={onToggleLowPower}
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-semibold border transition-colors ${
          isLowPower
            ? "bg-amber-500/20 border-amber-400/50 text-amber-300"
            : "bg-slate-800/70 border-slate-700/60 text-slate-400 hover:text-white"
        }`}
      >
        <Zap className="w-3 h-3" aria-hidden="true" />
        <span className="hidden xl:inline">Low-Power</span>
      </button>
    </>
  );
}
