"use client";

import React from "react";
import { Copy, Lock, Palette, Sparkles, Trash2, Unlock } from "lucide-react";

const SWATCH_COLORS = [
  "#fef08a",
  "#bbf7d0",
  "#bae6fd",
  "#ddd6fe",
  "#fbcfe8",
  "#1e293b",
] as const;

export interface FloatingSelectionToolbarProps {
  selectedCount: number;
  isLocked?: boolean;
  /** Viewport-space anchor centered above the selection bounds. */
  anchorX: number;
  anchorY: number;
  onChangeColor?: (hex: string) => void;
  onToggleLock?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
  onAutoOrganize?: () => void;
  readOnly?: boolean;
}

/**
 * Contextual floating toolbar displayed above selected canvas node(s).
 */
export function FloatingSelectionToolbar({
  selectedCount,
  isLocked = false,
  anchorX,
  anchorY,
  onChangeColor,
  onToggleLock,
  onDuplicate,
  onDelete,
  onAutoOrganize,
  readOnly = false,
}: FloatingSelectionToolbarProps) {
  if (selectedCount <= 0 || readOnly) return null;

  const clampedTop = Math.max(12, anchorY - 52);

  return (
    <div
      role="toolbar"
      aria-label={`Selection actions (${selectedCount} selected)`}
      style={{
        left: `${Math.max(12, anchorX)}px`,
        top: `max(calc(var(--vc-topbar-h, 64px) + 8px), ${Math.round(clampedTop)}px)`,
        transform: "translateX(-50%)",
        backgroundColor: "var(--vc-surface-elevated)",
        borderColor: "var(--vc-border-strong)",
        color: "var(--vc-text)",
        boxShadow: "var(--vc-shadow-glass)",
      }}
      className="fixed z-[var(--vc-z-hud-dock)] inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 backdrop-blur-md"
    >
      <span className="px-1.5 text-[11px] font-semibold text-[var(--vc-text-muted)] tabular-nums">
        {selectedCount}
      </span>

      {onChangeColor && (
        <div
          className="inline-flex items-center gap-1 px-1.5 border-l border-r border-[var(--vc-border)]"
          role="group"
          aria-label="Node color"
        >
          <Palette className="w-3.5 h-3.5 text-[var(--vc-text-muted)] mr-0.5" aria-hidden="true" />
          {SWATCH_COLORS.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => onChangeColor(hex)}
              aria-label={`Set color ${hex}`}
              style={{ backgroundColor: hex }}
              className="w-4 h-4 rounded-full border border-[var(--vc-border-strong)] hover:scale-110 transition-transform"
            />
          ))}
        </div>
      )}

      {onAutoOrganize && selectedCount > 1 && (
        <button
          type="button"
          onClick={onAutoOrganize}
          aria-label="Auto-organize selection"
          title="Auto-organize selection"
          className="p-1.5 rounded-lg hover:bg-[var(--vc-surface-hover)] text-[var(--vc-accent)]"
        >
          <Sparkles className="w-3.5 h-3.5" />
        </button>
      )}

      {onDuplicate && (
        <button
          type="button"
          onClick={onDuplicate}
          aria-label="Duplicate selected nodes"
          title="Duplicate"
          className="p-1.5 rounded-lg hover:bg-[var(--vc-surface-hover)] text-[var(--vc-text)]"
        >
          <Copy className="w-3.5 h-3.5" />
        </button>
      )}

      {onToggleLock && (
        <button
          type="button"
          onClick={onToggleLock}
          aria-pressed={isLocked}
          aria-label={isLocked ? "Unlock selection" : "Lock selection"}
          title={isLocked ? "Unlock" : "Lock"}
          className="p-1.5 rounded-lg hover:bg-[var(--vc-surface-hover)] text-[var(--vc-text)]"
        >
          {isLocked ? <Lock className="w-3.5 h-3.5 text-amber-400" /> : <Unlock className="w-3.5 h-3.5" />}
        </button>
      )}

      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label="Delete selected nodes"
          title="Delete"
          className="p-1.5 rounded-lg hover:bg-rose-500/20 text-[var(--vc-danger)]"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
