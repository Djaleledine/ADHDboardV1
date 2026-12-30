"use client";

import React from "react";
import { Briefcase, Focus, Mic } from "lucide-react";
import type { FocusPreviewMode } from "../engine/formations";

export interface CoPilotFocusChapterProps {
  focusMode: FocusPreviewMode;
  onFocusModeChange: (mode: FocusPreviewMode) => void;
}

const MODES: ReadonlyArray<{
  id: FocusPreviewMode;
  label: string;
  desc: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "corporate",
    label: "Corporate Clean",
    desc: "Balanced spatial overview with calm grid contrast for stakeholder reviews.",
    Icon: Briefcase,
  },
  {
    id: "focus",
    label: "Focus Mode",
    desc: "Peripheral cards dim smoothly outward so your active node owns the room.",
    Icon: Focus,
  },
  {
    id: "meeting",
    label: "Meeting Co-Pilot",
    desc: "Acoustic resonance core surfaces live Cue Cards on keyword or timer triggers.",
    Icon: Mic,
  },
];

export function CoPilotFocusChapter({
  focusMode,
  onFocusModeChange,
}: CoPilotFocusChapterProps) {
  const active = MODES.find((m) => m.id === focusMode) ?? MODES[0]!;

  return (
    <section
      id="chapter-4"
      data-chapter="4"
      aria-labelledby="copilot-heading"
      className="vc-chapter"
    >
      <div className="vc-chapter-card">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-teal-400">
          04 · Meeting Co-Pilot &amp; Focus Mode
        </p>

        <h2 id="copilot-heading" className="vc-chapter-title">
          Instant Clarity When the Call Goes Live
        </h2>

        <p className="text-sm sm:text-base text-[var(--vc-text-muted)] leading-relaxed">
          Switch between Corporate Clean, Hyperfocus dimming, and the Live Meeting Co-Pilot with one keystroke. Preview how the outer spatial lattice responds right now.
        </p>

        <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label="Workspace mode preview">
          {MODES.map(({ id, label, Icon }) => {
            const isActive = id === focusMode;
            return (
              <button
                key={id}
                type="button"
                data-focus-preview={id}
                aria-pressed={isActive}
                onClick={() => onFocusModeChange(id)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  isActive
                    ? "border-teal-400 bg-teal-500/15 text-[var(--vc-text)]"
                    : "border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text-muted)] hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="rounded-xl border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3.5">
          <div className="text-sm font-bold text-[var(--vc-text)]">{active.label}</div>
          <p className="mt-1 text-xs text-[var(--vc-text-muted)]">{active.desc}</p>
        </div>
      </div>
    </section>
  );
}
