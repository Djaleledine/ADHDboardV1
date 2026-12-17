"use client";

import React from "react";
import dynamic from "next/dynamic";
import { ErrorBoundary } from "../../../components/ErrorBoundary";

const CanvasViewport = dynamic(
  () => import("../../../canvas/CanvasViewport").then((mod) => mod.CanvasViewport),
  {
    ssr: false,
    loading: () => (
      <div className="w-screen h-screen flex flex-col items-center justify-center bg-[#090d16] text-slate-200 gap-4 select-none">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-violet-500 flex items-center justify-center shadow-lg shadow-sky-500/20 animate-pulse">
          <span className="text-lg font-black text-slate-950">A1</span>
        </div>
        <div className="text-center space-y-1">
          <div className="text-sm font-bold tracking-tight text-white">
            Booting ADHDboardV1 Spatial OS
          </div>
          <div className="text-xs text-slate-400">
            Initializing Rust/WASM R-Tree &amp; local-first CRDT engine...
          </div>
        </div>
      </div>
    ),
  }
);

export function RoomClientLoader({ roomId }: { roomId: string }) {
  return (
    <ErrorBoundary fallbackTitle="ADHDboardV1 Workspace Recovery">
      <CanvasViewport roomId={roomId} />
    </ErrorBoundary>
  );
}
