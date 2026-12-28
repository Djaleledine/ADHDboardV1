"use client";

import React, { useEffect, useId } from "react";
import { X } from "lucide-react";

export interface MobileBottomSheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxHeightClass?: string;
}

/**
 * Accessible spring-animated bottom sheet for mobile PWA interactions.
 * Handles Escape key dismissal, backdrop tap, and iOS/Android home-indicator safe-area padding.
 */
export function MobileBottomSheet({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxHeightClass = "max-h-[82dvh]",
}: MobileBottomSheetProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`w-full max-w-xl rounded-t-[var(--vc-radius-2xl)] border-t border-x border-[var(--vc-border-strong)] bg-[var(--vc-surface-popover)] text-[var(--vc-text)] shadow-[var(--vc-shadow-popover)] vc-animate-slide-up flex flex-col overflow-hidden ${maxHeightClass}`}
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        {/* Drag handle */}
        <div className="flex justify-center pt-2.5 pb-1" aria-hidden="true">
          <div className="h-1 w-10 rounded-full bg-[var(--vc-border-strong)]" />
        </div>

        <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-1 border-b border-[var(--vc-border)]">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-[var(--vc-text-muted)] truncate mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sheet"
            className="min-w-[44px] min-h-[44px] -mr-2 -my-1.5 inline-flex items-center justify-center rounded-full text-[var(--vc-text-muted)] hover:bg-[var(--vc-surface-hover)] hover:text-[var(--vc-text)] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3">{children}</div>
      </div>
    </div>
  );
}
