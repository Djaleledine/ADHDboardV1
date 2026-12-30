"use client";

import React, { useEffect, useMemo } from "react";

export interface DlpWatermarkOverlayProps {
  /** Viewer email displayed diagonally across the board (required for DLP attribution). */
  viewerEmail: string;
  /** Optional ISO timestamp (defaults to mount time truncated to minute UTC). */
  timestampIso?: string;
  /** Optional label prefix such as organization name or "CONFIDENTIAL". */
  classificationLabel?: string;
  /** When true, blocks copy, cut, context menu, and Cmd/Ctrl+P/S shortcuts. */
  disableCopyExport?: boolean;
  /** Opacity between 0.04 and 0.25 (default: 0.1). */
  opacity?: number;
}

function escapeSvgText(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Non-interactive diagonal DLP watermark overlay for guest-shared and regulated boards.
 * Optionally enforces client-side copy/export deterrence with a subtle status pill.
 */
export function DlpWatermarkOverlay({
  viewerEmail,
  timestampIso,
  classificationLabel = "CONFIDENTIAL",
  disableCopyExport = false,
  opacity = 0.1,
}: DlpWatermarkOverlayProps) {
  const safeOpacity = Math.min(0.25, Math.max(0.04, opacity));

  const displayTimestamp = useMemo(() => {
    if (timestampIso && timestampIso.trim()) return timestampIso.trim();
    return new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
  }, [timestampIso]);

  const watermarkDataUri = useMemo(() => {
    const line1 = escapeSvgText(classificationLabel.slice(0, 40));
    const line2 = escapeSvgText(viewerEmail.slice(0, 80));
    const line3 = escapeSvgText(displayTimestamp.slice(0, 40));
    const svg = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="380" height="220" viewBox="0 0 380 220">`,
      `<g transform="translate(190,110) rotate(-26)" fill="currentColor" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif">`,
      `<text x="0" y="-14" font-size="11" font-weight="700" letter-spacing="2" fill="#94a3b8">${line1}</text>`,
      `<text x="0" y="6" font-size="13" font-weight="600" fill="#94a3b8">${line2}</text>`,
      `<text x="0" y="24" font-size="10" font-weight="500" fill="#94a3b8">${line3}</text>`,
      `</g>`,
      `</svg>`,
    ].join("");
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }, [classificationLabel, viewerEmail, displayTimestamp]);

  useEffect(() => {
    if (!disableCopyExport) return;
    const blockEvent = (e: Event) => {
      e.preventDefault();
    };
    const blockShortcut = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && (key === "c" || key === "x" || key === "p" || key === "s")) {
        e.preventDefault();
      }
    };
    document.addEventListener("copy", blockEvent, true);
    document.addEventListener("cut", blockEvent, true);
    document.addEventListener("contextmenu", blockEvent, true);
    document.addEventListener("keydown", blockShortcut, true);
    return () => {
      document.removeEventListener("copy", blockEvent, true);
      document.removeEventListener("cut", blockEvent, true);
      document.removeEventListener("contextmenu", blockEvent, true);
      document.removeEventListener("keydown", blockShortcut, true);
    };
  }, [disableCopyExport]);

  return (
    <>
      <div
        aria-hidden="true"
        data-testid="dlp-watermark-overlay"
        style={{
          position: "fixed",
          inset: 0,
          pointerEvents: "none",
          userSelect: "none",
          WebkitUserSelect: "none",
          zIndex: 40,
          opacity: safeOpacity,
          backgroundImage: `url("${watermarkDataUri}")`,
          backgroundRepeat: "repeat",
          backgroundSize: "380px 220px",
        }}
      />
      {disableCopyExport && (
        <div
          role="status"
          aria-live="polite"
          data-testid="dlp-copy-lock-badge"
          className="fixed bottom-3 right-3 z-40 pointer-events-none select-none rounded-lg border border-amber-500/40 bg-slate-950/85 px-2.5 py-1 text-[11px] font-medium text-amber-200 shadow-lg"
        >
          DLP View-Only · Copy &amp; Export Disabled ({viewerEmail})
        </div>
      )}
    </>
  );
}
