"use client";

import React from "react";
import {
  Camera,
  Mic,
  Presentation,
  QrCode,
  Radio,
  Smartphone,
  Timer,
} from "lucide-react";
import type { DemoMobileEvent } from "./types";

export interface EmbeddedMobileFrameProps {
  mobileEvent: DemoMobileEvent | null;
}

export function EmbeddedMobileFrame({ mobileEvent }: EmbeddedMobileFrameProps) {
  if (!mobileEvent) return null;

  const Icon =
    mobileEvent.screen === "pair"
      ? QrCode
      : mobileEvent.screen === "remote"
        ? Presentation
        : mobileEvent.screen === "teleprompter"
          ? Radio
          : mobileEvent.screen === "capture"
            ? Mic
            : mobileEvent.screen === "focus"
              ? Timer
              : Smartphone;

  return (
    <aside
      aria-label="Mobile PWA Companion preview"
      className="w-[248px] shrink-0 rounded-[28px] border-[3px] p-2.5 shadow-2xl"
      style={{
        backgroundColor: "#05070c",
        borderColor: "var(--vc-border-strong)",
        color: "#f8fafc",
      }}
    >
      {/* Notch */}
      <div className="mx-auto mb-2.5 h-3.5 w-20 rounded-full bg-slate-900" aria-hidden="true" />

      <div className="flex min-h-[268px] flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950 p-3.5">
        <div>
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-sky-400">
            <span className="inline-flex items-center gap-1">
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              /m/{mobileEvent.screen}
            </span>
            <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] text-emerald-300">
              PWA
            </span>
          </div>

          <h3 className="mt-2.5 text-sm font-bold leading-snug text-white">
            {mobileEvent.headline}
          </h3>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
            {mobileEvent.detail}
          </p>

          {mobileEvent.incomingCue && (
            <div className="mt-3 rounded-xl border border-sky-500/50 bg-sky-500/15 p-2.5 text-[11px]">
              <div className="text-[9px] font-bold uppercase tracking-wider text-sky-300">
                Private 2nd-Screen Cue
              </div>
              <p className="mt-0.5 font-medium text-white">{mobileEvent.incomingCue}</p>
            </div>
          )}

          {typeof mobileEvent.slideIndex === "number" && (
            <div className="mt-3 rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-center">
              <div className="text-[10px] text-slate-400">Active Presentation Frame</div>
              <div className="mt-0.5 text-lg font-extrabold text-white">
                Slide {mobileEvent.slideIndex}
              </div>
            </div>
          )}

          {mobileEvent.capturedNote && (
            <div className="mt-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-2.5 text-[11px]">
              <div className="inline-flex items-center gap-1 text-[9px] font-bold uppercase text-emerald-300">
                <Camera className="h-3 w-3" aria-hidden="true" />
                Mobile Inbox Synced
              </div>
              <p className="mt-0.5 text-slate-100">{mobileEvent.capturedNote}</p>
            </div>
          )}
        </div>

        <div className="mt-3 grid grid-cols-4 gap-1 border-t border-slate-800 pt-2 text-center text-[9px] text-slate-400">
          <span className={mobileEvent.screen === "install" ? "font-bold text-sky-400" : ""}>Board</span>
          <span className={mobileEvent.screen === "capture" ? "font-bold text-sky-400" : ""}>Capture</span>
          <span className={mobileEvent.screen === "focus" ? "font-bold text-sky-400" : ""}>Focus</span>
          <span
            className={
              mobileEvent.screen === "remote" ||
              mobileEvent.screen === "teleprompter" ||
              mobileEvent.screen === "pair"
                ? "font-bold text-sky-400"
                : ""
            }
          >
            Remote
          </span>
        </div>
      </div>
    </aside>
  );
}
