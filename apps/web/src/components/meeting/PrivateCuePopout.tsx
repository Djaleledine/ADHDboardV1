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
      pipWin.document.title = "VeloCanvas — Private Cue HUD";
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
    popup.document.title = "VeloCanvas — Private Cue HUD";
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
        className="fixed bottom-4 left-4 z-50 max-w-sm p-3.5 rounded-2xl bg-slate-950 border border-amber-500/60 shadow-2xl text-slate-100 space-y-2"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Pop-Out HUD Blocked</span>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close notice"
            className="p-0.5 rounded hover:bg-slate-800 text-slate-400"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed flex items-start gap-2">
          <EyeOff className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Private cue hidden while screen-sharing — allow pop-ups to open Private HUD.
          </span>
        </p>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void attemptOpen()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold"
          >
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
            Retry Pop-Out
          </button>
        </div>
      </div>
    );
  }

  return createPortal(
    <div className="min-h-screen w-full p-4 bg-[#090d16] text-slate-100 flex flex-col gap-3 font-sans">
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-rose-400" aria-hidden="true" />
          <div>
            <div className="text-xs font-bold text-white">Private Cue HUD</div>
            <div className="text-[10px] text-slate-400">
              {popoutMode === "pip" ? "Picture-in-Picture" : "Isolated Popup"} ·{" "}
              {formatCallTime(elapsedSec)}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {talkRatioLabel && (
            <span
              data-testid="private-hud-talk-ratio"
              className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-[10px] font-mono font-semibold text-sky-300"
              title="Local Presenter / Prospect talk-time ratio"
            >
              {talkRatioLabel}
            </span>
          )}
          <button
            type="button"
            onClick={handleClose}
            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200"
          >
            Close
          </button>
        </div>
      </header>

      {activeRule ? (
        <section className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-white">{activeRule.label}</h2>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-semibold uppercase">
              {activeRule.visibility}
            </span>
          </div>
          {activeRule.privateNotes ? (
            <div className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
              {activeRule.privateNotes}
            </div>
          ) : (
            <p className="text-xs text-slate-400 italic">
              No private battlecard notes attached to this cue rule.
            </p>
          )}
          {activeRule.phrases.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {activeRule.phrases.map((p) => (
                <span
                  key={p}
                  className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-sky-300"
                >
                  {p}
                </span>
              ))}
            </div>
          )}
        </section>
      ) : (
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-400 text-center">
          No cue selected yet. Waiting for trigger or Quick Switch.
        </div>
      )}

      {privateRules.length > 0 && (
        <section className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Your Private Battlecards ({privateRules.length})
          </div>
          <div className="space-y-1.5 max-h-[160px] overflow-y-auto">
            {privateRules.map((rule) => (
              <div
                key={rule.id}
                className="p-2 rounded-lg bg-slate-900/70 border border-slate-800 text-[11px] space-y-0.5"
              >
                <div className="font-semibold text-white">{rule.label}</div>
                {rule.privateNotes && (
                  <div className="text-slate-300 line-clamp-2">{rule.privateNotes}</div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {bilingualCaption && (
        <section
          data-testid="private-hud-bilingual-caption"
          className="p-2.5 rounded-xl bg-slate-900/90 border border-sky-500/30 space-y-1"
        >
          <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">
            Live Caption
          </div>
          <p className="text-xs text-slate-100 leading-relaxed">{bilingualCaption}</p>
        </section>
      )}

      {liveTranscript.length > 0 && (
        <section className="space-y-1.5 mt-auto pt-2 border-t border-slate-800">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Live Transcript
          </div>
          <div className="space-y-1 max-h-[110px] overflow-y-auto text-[11px] text-slate-300">
            {liveTranscript.slice(-5).map((line, i) => (
              <div key={line.id ?? `${line.timestampMs}-${i}`}>
                <span className="text-sky-400 font-semibold">{line.speaker ?? "Speaker"}:</span>{" "}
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
