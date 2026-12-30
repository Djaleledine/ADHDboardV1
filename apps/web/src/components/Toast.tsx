"use client";

import React from "react";
import { CheckCircle2, Info, Sparkles } from "lucide-react";

export interface ToastMessage {
  id: number;
  text: string;
  tone?: "info" | "success" | "accent";
}

interface ToastProps {
  toast: ToastMessage | null;
}

export function Toast({ toast }: ToastProps) {
  if (!toast) return null;

  const Icon =
    toast.tone === "success" ? CheckCircle2 : toast.tone === "accent" ? Sparkles : Info;

  const colors =
    toast.tone === "success"
      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-500 dark:text-emerald-200"
      : toast.tone === "accent"
        ? "bg-violet-500/15 border-violet-500/40 text-violet-500 dark:text-violet-200"
        : "os-popover";

  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-[var(--vc-z-toast)] inline-flex items-center gap-2 px-4 py-2 rounded-full border backdrop-blur-xl shadow-2xl text-xs font-medium pointer-events-none vc-animate-pop ${colors}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{toast.text}</span>
    </div>
  );
}
