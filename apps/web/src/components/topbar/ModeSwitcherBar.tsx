"use client";

import React from "react";
import { Brain, Briefcase, Video } from "lucide-react";
import type { WorkspaceMode } from "../../stores/useModeStore";
import { useShortcutLabel } from "../../lib/shortcuts";

export interface ModeSwitcherBarProps {
  activeMode: WorkspaceMode;
  isLowPower: boolean;
  onChangeMode: (mode: WorkspaceMode) => void;
  onToggleLowPower: () => void;
}

const MODE_OPTIONS = [
  { id: "corporate", label: "Work", title: "Work", icon: Briefcase },
  { id: "focus", label: "Focus", title: "Focus", icon: Brain },
  { id: "meeting", label: "Call", title: "Call", icon: Video },
] as const;

export function ModeSwitcherBar({
  activeMode,
  onChangeMode,
}: ModeSwitcherBarProps) {
  const shortcut = useShortcutLabel("CmdOrCtrl+Shift+M");

  return (
    <div
      role="group"
      aria-label="Workspace mode"
      className="flex items-center gap-0.5 p-1 rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)]"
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
            title={`${title} (${shortcut})`}
            onClick={() => onChangeMode(id)}
            className={`inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg text-[13px] font-semibold transition-colors ${
              active
                ? "bg-[var(--vc-surface)] text-[var(--vc-text)] shadow-sm border border-[var(--vc-border)]"
                : "text-[var(--vc-text-muted)] hover:text-[var(--vc-text)] border border-transparent"
            }`}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
