"use client";

import React from "react";
import { Bot, MousePointer2, WifiOff } from "lucide-react";
import type { DemoSimulatedPeer } from "./types";

export interface SimulatedPeersOverlayProps {
  peers: DemoSimulatedPeer[];
  simulatedOffline: boolean;
  showNoBotBadge: boolean;
  laserPoint: { x: number; y: number } | null;
  reducedMotion: boolean;
}

export function SimulatedPeersOverlay({
  peers,
  simulatedOffline,
  showNoBotBadge,
  laserPoint,
  reducedMotion,
}: SimulatedPeersOverlayProps) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-hidden="true">
      {simulatedOffline && (
        <div
          className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-lg backdrop-blur"
          style={{
            backgroundColor: "var(--vc-surface-glass)",
            borderColor: "var(--vc-warning)",
            color: "var(--vc-warning)",
          }}
        >
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="h-3.5 w-3.5" />
            Offline / TGV Mode — Edits queued locally &amp; merged via Yjs v2
          </span>
        </div>
      )}

      {showNoBotBadge && (
        <div
          className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold shadow-lg"
          style={{
            backgroundColor: "var(--vc-surface)",
            borderColor: "var(--vc-success)",
            color: "var(--vc-success)",
          }}
        >
          <Bot className="h-3.5 w-3.5 line-through" />
          <span className="line-through opacity-75">AI Notetaker Bot</span>
          <span>Zero bot in your call</span>
        </div>
      )}

      {laserPoint && (
        <div
          className="absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-500 shadow-[0_0_24px_8px_rgba(244,63,94,0.65)]"
          style={{
            left: `${Math.max(5, Math.min(95, laserPoint.x))}%`,
            top: `${Math.max(8, Math.min(90, laserPoint.y))}%`,
            transition: reducedMotion ? "none" : "left 450ms ease, top 450ms ease",
          }}
        />
      )}

      {peers.map((peer) => (
        <div
          key={peer.id}
          className="absolute flex items-start gap-1"
          style={{
            left: `${Math.max(4, Math.min(90, peer.x))}%`,
            top: `${Math.max(8, Math.min(82, peer.y))}%`,
            transition: reducedMotion ? "none" : "left 650ms ease, top 650ms ease",
          }}
        >
          <MousePointer2
            className="h-4 w-4 drop-shadow"
            style={{ color: peer.color, fill: peer.color }}
          />
          <div
            className="rounded-lg px-2 py-0.5 text-[10px] font-bold text-slate-950 shadow-md"
            style={{ backgroundColor: peer.color }}
          >
            {peer.name} · {peer.city}
            {peer.action ? <span className="ml-1 font-normal opacity-85">({peer.action})</span> : null}
          </div>
        </div>
      ))}
    </div>
  );
}
