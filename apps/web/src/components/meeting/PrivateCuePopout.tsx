"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CallCueRule } from "@velocanvas/sync";
import { AlertTriangle, ExternalLink, EyeOff, Lock, X } from "lucide-react";
import { useMeetingStore } from "../../stores/useMeetingStore";
import { formatCallTime } from "../../meeting/call-clock";

export type PopoutMode = "pip" | "popup" | "blocked";

interface DocumentPiPWindowApi {
  requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
}

export interface OpenPrivateHudResult {
  mode: PopoutMode;
  targetWindow: Window | null;
}

function cloneStylesIntoWindow(sourceDoc: Document, targetDoc: Document): void {
  const sheets = Array.from(sourceDoc.styleSheets);
  for (const sheet of sheets) {
    try {
      const rules = sheet.cssRules;
      if (!rules) continue;
      const styleEl = targetDoc.createElement("style");
      styleEl.textContent = Array.from(rules)
        .map((r) => r.cssText)
        .join("\n");
      targetDoc.head.appendChild(styleEl);
    } catch {
      if (sheet.href) {
        const link = targetDoc.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        targetDoc.head.appendChild(link);
      }
    }
  }
}

/**
 * Opens an isolated window for private presenter cues so screen sharing the main
 * canvas never exposes battlecards or private talking points.
 * Prefers `Document Picture-in-Picture`, falls back to a popup window, and safely
 * returns `"blocked"` when pop-ups are suppressed by the browser.
 */
export async function openPrivateCueHud(
  options?: { width?: number; height?: number }
): Promise<OpenPrivateHudResult> {
  if (typeof window === "undefined") {
    return { mode: "blocked", targetWindow: null };
  }

  const width = options?.width ?? 380;
  const height = options?.height ?? 520;
  const pipApi = (window as unknown as { documentPictureInPicture?: DocumentPiPWindowApi })
    .documentPictureInPicture;

  if (pipApi && typeof pipApi.requestWindow === "function") {
    try {
      const pipWin = await pipApi.requestWindow({ width, height });
      pipWin.document.title = "VeloCanvas — Private cues";
      pipWin.document.body.style.margin = "0";
      pipWin.document.body.style.background = "#090d16";
      pipWin.document.body.style.color = "#f8fafc";
      cloneStylesIntoWindow(document, pipWin.document);
      return { mode: "pip", targetWindow: pipWin };
    } catch {
      // Fall through to popup fallback if PiP is denied or unsupported.
    }
  }

  try {
    const popup = window.open(
      "",
      "velocanvas-private-hud",
      `popup=yes,width=${width},height=${height},resizable=yes,scrollbars=yes`
    );
    if (!popup || popup.closed) {
      return { mode: "blocked", targetWindow: null };
    }
    popup.document.title = "VeloCanvas — Private cues";
    popup.document.body.style.margin = "0";
    popup.document.body.style.background = "#090d16";
    popup.document.body.style.color = "#f8fafc";
    cloneStylesIntoWindow(document, popup.document);
    return { mode: "popup", targetWindow: popup };
  } catch {
    return { mode: "blocked", targetWindow: null };
  }
}

export interface PrivateCuePopoutProps {
  /** Controlled open flag (if omitted, reads `useMeetingStore.popoutOpen`). */
  open?: boolean;
  onClose?: () => void;
  /** Optional bilingual caption line displayed strictly inside the Private HUD. */
  bilingualCaption?: string | null;
  /** Optional Presenter/Prospect talk-time ratio pill label (e.g. "54% / 46%"). */
  talkRatioLabel?: string | null;
}

/**
 * React portal mounting private cue notes strictly inside a Document PiP or
 * popup window. If pop-ups are blocked, renders a safe masked notice in the main
 * window with zero private note content leaked into the shared DOM.
 */
export function PrivateCuePopout({
  open,
  onClose,
  bilingualCaption,
  talkRatioLabel,
}: PrivateCuePopoutProps) {
  const storePopoutOpen = useMeetingStore((s) => s.popoutOpen);
  const setPopoutOpen = useMeetingStore((s) => s.setPopoutOpen);
  const activeCueId = useMeetingStore((s) => s.activeCueId);
  const rules = useMeetingStore((s) => s.rules);
  const privateRules = useMeetingStore((s) => s.privateRules);
  const elapsedSec = useMeetingStore((s) => s.elapsedSec);
  const liveTranscript = useMeetingStore((s) => s.liveTranscript);

  const isOpen = open ?? storePopoutOpen;
  const [popoutWindow, setPopoutWindow] = useState<Window | null>(null);
  const [mountNode, setMountNode] = useState<HTMLElement | null>(null);
  const [popoutMode, setPopoutMode] = useState<PopoutMode | null>(null);
  const closingRef = useRef(false);

  const allRules: CallCueRule[] = useMemo(
    () => [...privateRules, ...rules],
    [privateRules, rules]
  );

  const activeRule = useMemo(() => {
    if (activeCueId) {
      const hit = allRules.find((r) => r.id === activeCueId);
      if (hit) return hit;
    }
    return privateRules[0] ?? rules[0] ?? null;
  }, [activeCueId, allRules, privateRules, rules]);

  const handleClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setPopoutOpen(false);
    setMountNode(null);
    setPopoutMode(null);
    if (popoutWindow && !popoutWindow.closed) {
      popoutWindow.close();
    }
    setPopoutWindow(null);
    onClose?.();
    closingRef.current = false;
  }, [popoutWindow, setPopoutOpen, onClose]);

  const attemptOpen = useCallback(async () => {
    const result = await openPrivateCueHud({ width: 380, height: 520 });
    setPopoutMode(result.mode);
    if (result.mode === "blocked" || !result.targetWindow) {
      setPopoutWindow(null);
      setMountNode(null);
      return;
    }
    const win = result.targetWindow;
    let container = win.document.getElementById("vc-private-hud-root");
    if (!container) {
      container = win.document.createElement("div");
      container.id = "vc-private-hud-root";
      win.document.body.innerHTML = "";
      win.document.body.appendChild(container);
    }
    win.addEventListener("pagehide", handleClose, { once: true });
    setPopoutWindow(win);
    setMountNode(container);
  }, [handleClose]);

  useEffect(() => {
    if (isOpen && !popoutWindow && popoutMode !== "blocked") {
      void attemptOpen();
    }
    if (!isOpen && popoutWindow) {
      if (!popoutWindow.closed) {
        popoutWindow.close();
      }
      setPopoutWindow(null);
      setMountNode(null);
      setPopoutMode(null);
    }
  }, [isOpen, popoutWindow, popoutMode, attemptOpen]);

  useEffect(() => {
    return () => {
      if (popoutWindow && !popoutWindow.closed) {
        popoutWindow.close();
      }
    };
  }, [popoutWindow]);

  if (!isOpen) return null;

  // Blocked fallback: NEVER render privateNotes into the main shared DOM!
  if (popoutMode === "blocked" || !mountNode) {
    return (
      <div
        role="alert"
        data-testid="private-hud-blocked-notice"
        data-wheel-trap="true"
        className="fixed bottom-4 left-4 z-[var(--vc-z-popover)] max-w-sm p-3.5 rounded-2xl os-popover border border-amber-500/60 shadow-2xl os-text-primary space-y-2"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-400">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Private cues window blocked</span>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close notice"
            className="p-0.5 rounded hover:bg-[var(--vc-surface-hover)] os-text-muted"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
        <p className="text-xs os-text-muted leading-relaxed flex items-start gap-2">
          <EyeOff className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Private cue hidden while screen-sharing — allow pop-ups to open your private cues window.
          </span>
        </p>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void attemptOpen()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--vc-accent)] hover:opacity-90 text-[var(--vc-accent-contrast)] text-xs font-semibold"
          >
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
            Retry Pop-Out
          </button>
        </div>
      </div>
    );
  }

  return createPortal(
    <div className="min-h-screen w-full p-4 bg-[var(--vc-bg)] os-text-primary flex flex-col gap-3 font-sans">
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--vc-border)]">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-rose-400" aria-hidden="true" />
          <div>
            <div className="text-xs font-bold os-text-primary">Private cues</div>
            <div className="text-[10px] os-text-muted">
              {popoutMode === "pip" ? "Picture-in-Picture" : "Isolated Popup"} ·{" "}
              {formatCallTime(elapsedSec)}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {talkRatioLabel && (
            <span
              data-testid="private-hud-talk-ratio"
              className="px-2 py-0.5 rounded-full bg-[var(--vc-surface)] border border-[var(--vc-border)] text-[10px] font-mono font-semibold text-[var(--vc-accent)]"
              title="Local Presenter / Prospect talk-time ratio"
            >
              {talkRatioLabel}
            </span>
          )}
          <button
            type="button"
            onClick={handleClose}
            className="px-2 py-1 rounded-lg os-surface-btn border text-[11px]"
          >
            Close
          </button>
        </div>
      </header>

      {activeRule ? (
        <section className="p-3.5 rounded-xl bg-[var(--vc-surface)] border border-[var(--vc-border)] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold os-text-primary">{activeRule.label}</h2>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 font-semibold uppercase">
              {activeRule.visibility}
            </span>
          </div>
          {activeRule.privateNotes ? (
            <div className="text-xs os-text-primary whitespace-pre-wrap leading-relaxed">
              {activeRule.privateNotes}
            </div>
          ) : (
            <p className="text-xs os-text-muted italic">
              No private battlecard notes attached to this cue rule.
            </p>
          )}
          {activeRule.phrases.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {activeRule.phrases.map((p) => (
                <span
                  key={p}
                  className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--vc-surface-elevated)] text-[var(--vc-accent)]"
                >
                  {p}
                </span>
              ))}
            </div>
          )}
        </section>
      ) : (
        <div className="p-4 rounded-xl bg-[var(--vc-surface)] border border-[var(--vc-border)] text-xs os-text-muted text-center">
          No cue selected yet. Waiting for trigger or Quick Switch.
        </div>
      )}

      {privateRules.length > 0 && (
        <section className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
            Your Private Battlecards ({privateRules.length})
          </div>
          <div
            data-wheel-trap="true"
            className="space-y-1.5 max-h-[160px] overflow-y-auto overscroll-contain"
          >
            {privateRules.map((rule) => (
              <div
                key={rule.id}
                className="p-2 rounded-lg bg-[var(--vc-surface-elevated)] border border-[var(--vc-border)] text-[11px] space-y-0.5"
              >
                <div className="font-semibold os-text-primary">{rule.label}</div>
                {rule.privateNotes && (
                  <div className="os-text-muted line-clamp-2">{rule.privateNotes}</div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {bilingualCaption && (
        <section
          data-testid="private-hud-bilingual-caption"
          style={{ borderColor: "color-mix(in srgb, var(--vc-accent) 30%, transparent)" }}
          className="p-2.5 rounded-xl bg-[var(--vc-surface)] border space-y-1"
        >
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--vc-accent)]">
            Live Caption
          </div>
          <p className="text-xs os-text-primary leading-relaxed">{bilingualCaption}</p>
        </section>
      )}

      {liveTranscript.length > 0 && (
        <section className="space-y-1.5 mt-auto pt-2 border-t border-[var(--vc-border)]">
          <div className="text-[10px] font-semibold uppercase tracking-wider os-text-muted">
            Live Transcript
          </div>
          <div
            data-wheel-trap="true"
            className="space-y-1 max-h-[110px] overflow-y-auto overscroll-contain text-[11px] os-text-muted"
          >
            {liveTranscript.slice(-5).map((line, i) => (
              <div key={line.id ?? `${line.timestampMs}-${i}`}>
                <span className="text-[var(--vc-accent)] font-semibold">{line.speaker ?? "Speaker"}:</span>{" "}
                <span>{line.text}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>,
    mountNode
  );
}
