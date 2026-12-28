"use client";

import React from "react";
import dynamic from "next/dynamic";
import type { CompanySegment } from "@velocanvas/sync";
import { ErrorBoundary } from "../../../components/ErrorBoundary";

const CanvasViewport = dynamic(
  () => import("../../../canvas/CanvasViewport").then((mod) => mod.CanvasViewport),
  {
    ssr: false,
    loading: () => (
      <div
        className="w-screen h-screen flex flex-col items-center justify-center bg-[#090d16] text-slate-200 gap-4 select-none"
        role="status"
        aria-live="polite"
      >
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-500 flex items-center justify-center shadow-lg shadow-sky-500/20">
          <span className="text-lg font-black text-slate-950">VC</span>
        </div>
        <div className="text-center space-y-1">
          <div className="text-sm font-bold tracking-tight text-white">
            Starting VeloCanvas Workspace
          </div>
          <div className="text-xs text-slate-400">
            Loading Rust/WASM spatial engine &amp; local-first CRDT sync…
          </div>
        </div>
      </div>
    ),
  }
);

export interface RoomClientLoaderProps {
  roomId: string;
  initialShareToken?: string;
  initialSegment?: CompanySegment;
}

export function RoomClientLoader({
  roomId,
  initialShareToken,
  initialSegment,
}: RoomClientLoaderProps) {
  return (
    <ErrorBoundary fallbackTitle="VeloCanvas Workspace Recovery">
      <CanvasViewport
        roomId={roomId}
        initialShareToken={initialShareToken}
        initialSegment={initialSegment}
      />
    </ErrorBoundary>
  );
}
