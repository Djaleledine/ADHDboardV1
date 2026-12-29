"use client";

import React, { useMemo, useRef, useState } from "react";
import type { CanvasNode, PeerAwarenessState } from "@velocanvas/sync";
import type { CameraState } from "../canvas/camera";
import { Map as MapIcon, Minimize2 } from "lucide-react";

interface MinimapProps {
  nodes: CanvasNode[];
  peers: PeerAwarenessState[];
  camera: CameraState;
  viewportWidth: number;
  viewportHeight: number;
  onNavigate: (worldCenterX: number, worldCenterY: number) => void;
}

const MAP_W = 196;
const MAP_H = 128;

export function Minimap({
  nodes,
  peers,
  camera,
  viewportWidth,
  viewportHeight,
  onNavigate,
}: MinimapProps) {
  const [collapsed, setCollapsed] = useState(false);
  const draggingRef = useRef(false);

  const bounds = useMemo(() => {
    const viewMinX = camera.x;
    const viewMinY = camera.y;
    const viewMaxX = camera.x + viewportWidth / camera.zoom;
    const viewMaxY = camera.y + viewportHeight / camera.zoom;

    let minX = viewMinX;
    let minY = viewMinY;
    let maxX = viewMaxX;
    let maxY = viewMaxY;

    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }

    const pad = 200;
    minX -= pad;
    minY -= pad;
    maxX += pad;
    maxY += pad;

    const worldW = Math.max(1, maxX - minX);
    const worldH = Math.max(1, maxY - minY);
    const scale = Math.min(MAP_W / worldW, MAP_H / worldH);
    const offsetX = (MAP_W - worldW * scale) * 0.5;
    const offsetY = (MAP_H - worldH * scale) * 0.5;

    return { minX, minY, scale, offsetX, offsetY };
  }, [nodes, camera, viewportWidth, viewportHeight]);

  if (collapsed) {
    return (
      <button
        type="button"
        aria-label="Show minimap"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => setCollapsed(false)}
        title="Show Minimap"
        className="fixed right-3 bottom-12 z-[var(--vc-z-hud)] inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl os-glass backdrop-blur-md border text-xs os-text-primary hover:bg-[var(--vc-surface-hover)] shadow-xl"
      >
        <MapIcon className="w-3.5 h-3.5 text-[var(--vc-accent)]" aria-hidden="true" />
        Map
      </button>
    );
  }

  const panFromClientPoint = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const wx = (mx - bounds.offsetX) / bounds.scale + bounds.minX;
    const wy = (my - bounds.offsetY) / bounds.scale + bounds.minY;
    onNavigate(wx, wy);
  };

  const vpX = (camera.x - bounds.minX) * bounds.scale + bounds.offsetX;
  const vpY = (camera.y - bounds.minY) * bounds.scale + bounds.offsetY;
  const vpW = (viewportWidth / camera.zoom) * bounds.scale;
  const vpH = (viewportHeight / camera.zoom) * bounds.scale;

  // Render up to 600 nodes in minimap for instant 60 FPS even on 10k-node stress boards
  const step = Math.max(1, Math.floor(nodes.length / 600));

  return (
    <div
      role="region"
      aria-label="Board minimap"
      data-wheel-trap="true"
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed right-3 bottom-12 z-[var(--vc-z-hud)] rounded-2xl os-glass backdrop-blur-md border shadow-2xl overflow-hidden"
    >
      <div className="flex items-center justify-between px-2.5 py-1 border-b border-[var(--vc-border)] text-[10px] font-mono os-text-muted">
        <span className="inline-flex items-center gap-1">
          <MapIcon className="w-3 h-3 text-[var(--vc-accent)]" aria-hidden="true" />
          Radar ({nodes.length})
        </span>
        <button
          type="button"
          aria-label="Collapse minimap"
          onClick={() => setCollapsed(true)}
          className="p-0.5 rounded hover:bg-[var(--vc-surface-hover)] os-text-muted hover:text-[var(--vc-text)]"
          title="Collapse Minimap"
        >
          <Minimize2 className="w-3 h-3" />
        </button>
      </div>
      <svg
        width={MAP_W}
        height={MAP_H}
        aria-label="Click or drag to navigate board"
        className="block cursor-crosshair bg-[var(--vc-canvas-bg)]"
        onPointerDown={(e) => {
          e.stopPropagation();
          draggingRef.current = true;
          panFromClientPoint(e);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          panFromClientPoint(e);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerLeave={() => {
          draggingRef.current = false;
        }}
      >
        {nodes.map((n, idx) => {
          if (idx % step !== 0) return null;
          const x = (n.x - bounds.minX) * bounds.scale + bounds.offsetX;
          const y = (n.y - bounds.minY) * bounds.scale + bounds.offsetY;
          const w = Math.max(2, n.width * bounds.scale);
          const h = Math.max(2, n.height * bounds.scale);
          if (n.type === "frame") {
            return (
              <rect
                key={n.id}
                x={x}
                y={y}
                width={w}
                height={h}
                fill="rgba(56,189,248,0.08)"
                stroke="rgba(148,163,184,0.45)"
                strokeWidth={0.8}
              />
            );
          }
          return (
            <rect
              key={n.id}
              x={x}
              y={y}
              width={w}
              height={h}
              rx={1}
              fill={n.type === "sticky" ? n.color : n.type === "checklist" ? "#34d399" : "#38bdf8"}
              opacity={0.8}
            />
          );
        })}

        {peers.map((p) => {
          if (!p.cursor) return null;
          const px = (p.cursor.x - bounds.minX) * bounds.scale + bounds.offsetX;
          const py = (p.cursor.y - bounds.minY) * bounds.scale + bounds.offsetY;
          return <circle key={p.clientId} cx={px} cy={py} r={3} fill={p.user.color} />;
        })}

        <rect
          x={vpX}
          y={vpY}
          width={Math.max(6, vpW)}
          height={Math.max(6, vpH)}
          fill="rgba(56,189,248,0.12)"
          stroke="#38bdf8"
          strokeWidth={1.2}
        />
      </svg>
    </div>
  );
}
