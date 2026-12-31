"use client";

import React from "react";
import { CheckCircle2, Info, Sparkles } from "lucide-react";

export interface ToastMessage {
  id: number;
  text: string;
  tone?: "info" | "success" | "accent";
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastProps {
  toast: ToastMessage | null;
  onPauseTimer?: (paused: boolean) => void;
  onDismiss?: () => void;
  bottomOffsetClass?: string;
}

export function Toast({ toast, onPauseTimer, onDismiss, bottomOffsetClass = "bottom-5" }: ToastProps) {
  if (!toast) return null;

  const Icon =
    toast.tone === "success" ? CheckCircle2 : toast.tone === "accent" ? Sparkles : Info;

  const colors =
    toast.tone === "success"
      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-200"
      : toast.tone === "accent"
        ? "text-[var(--vc-accent)]"
        : "os-popover";

  const accentStyle =
    toast.tone === "accent"
      ? {
          backgroundColor: "color-mix(in srgb, var(--vc-accent) 15%, var(--vc-surface))",
          borderColor: "color-mix(in srgb, var(--vc-accent) 45%, transparent)",
        }
      : undefined;

  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      onMouseEnter={() => onPauseTimer?.(true)}
      onMouseLeave={() => onPauseTimer?.(false)}
      onFocus={() => onPauseTimer?.(true)}
      onBlur={() => onPauseTimer?.(false)}
      style={accentStyle}
      className={`fixed ${bottomOffsetClass} left-1/2 -translate-x-1/2 z-[var(--vc-z-toast)] inline-flex items-center gap-3 px-4 py-2.5 rounded-full border backdrop-blur-xl shadow-2xl text-[13px] font-medium vc-animate-pop ${
        toast.onAction ? "pointer-events-auto" : "pointer-events-none"
      } ${colors}`}
    >
      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{toast.text}</span>
      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          onClick={() => {
            toast.onAction?.();
            onDismiss?.();
          }}
          className="px-2.5 py-1 rounded-full bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] font-semibold text-[13px] hover:opacity-90 transition-opacity cursor-pointer"
        >
          {toast.actionLabel}
        </button>
      )}
    </div>
  );
}
