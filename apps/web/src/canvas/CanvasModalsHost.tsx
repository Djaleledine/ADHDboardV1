"use client";

import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";

export interface CanvasModalsHostProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}

/**
 * Accessible canvas modal host with Escape-to-close, previous-focus restoration,
 * and a native `<button type="button">` backdrop (WCAG 2.1 AA / jsx-a11y safe).
 */
export function CanvasModalsHost({
  open,
  title,
  onClose,
  children,
  maxWidthClass = "max-w-2xl",
}: CanvasModalsHostProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusTimer = window.setTimeout(() => {
      panelRef.current?.focus();
    }, 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[950] flex items-center justify-center p-4">
      <button
        type="button"
        aria-label={`Close ${title}`}
        onClick={onClose}
        className="fixed inset-0 cursor-default bg-slate-950/70 backdrop-blur-sm border-0 p-0"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`relative z-10 w-full ${maxWidthClass} max-h-[88vh] flex flex-col overflow-hidden rounded-2xl border shadow-2xl outline-none`}
        style={{
          backgroundColor: "var(--vc-surface-elevated, #0f172a)",
          borderColor: "var(--vc-border-strong, rgba(148,163,184,0.3))",
          color: "var(--vc-text, #f1f5f9)",
        }}
      >
        <div
          className="flex items-center justify-between gap-3 px-4 py-3 border-b shrink-0"
          style={{ borderColor: "var(--vc-border, rgba(148,163,184,0.2))" }}
        >
          <h2 className="text-sm font-bold truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title} dialog`}
            className="p-1.5 rounded-lg hover:bg-slate-800/70 text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}
