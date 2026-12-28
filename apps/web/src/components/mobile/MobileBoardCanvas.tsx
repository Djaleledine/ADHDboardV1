"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CanvasNode } from "@velocanvas/sync";
import {
  LayoutGrid,
  List,
  Plus,
  Search,
  Sparkles,
  StickyNote,
  CheckSquare,
  FileText,
  X,
  Undo2,
  Redo2,
  Maximize2,
} from "lucide-react";
import { MobileBottomSheet } from "./MobileBottomSheet";

export interface MobileBoardCanvasProps {
  nodes: CanvasNode[];
  readOnly?: boolean;
  onSelectNode?: (node: CanvasNode) => void;
  onPatchNode?: (id: string, patch: Partial<CanvasNode>) => void;
  onQuickAdd?: (kind: "sticky" | "checklist" | "markdown", worldX: number, worldY: number) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onAutoOrganize?: () => void;
}

interface Camera {
  x: number;
  y: number;
  zoom: number;
}

function foldForSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss")
    .replace(/œ/gi, "oe")
    .replace(/æ/gi, "ae")
    .toLowerCase();
}

function getNodePreviewText(node: CanvasNode): string {
  if (node.type === "sticky") return node.text;
  if (node.type === "markdown") return node.markdown;
  if (node.type === "checklist") {
    return node.items.map((item) => `${item.done ? "✓" : "○"} ${item.text}`).join(" · ");
  }
  if (node.type === "kanban") {
    return node.columns.map((col) => `${col.title} (${col.cards.length})`).join(" · ");
  }
  if (node.type === "code") return `${node.language}: ${node.code.slice(0, 80)}`;
  if (node.type === "pdf") return node.fileName;
  if (node.type === "video") return node.fileName;
  return node.type;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function readToken(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const val = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

/**
 * Mobile-optimized Pure-Canvas2D spatial board (60 FPS, zero DOM nodes per card).
 * Supports:
 * - 1-finger pan with velocity inertia
 * - 2-finger pinch-zoom anchored at midpoint
 * - 2-finger tap undo / 3-finger tap redo
 * - Long-press quick-add menu
 * - Tap card -> accessible MobileBottomSheet editor
 * - Canvas <-> List View toggle, diacritic-folded offline search, 1-tap Auto-Organize
 */
export function MobileBoardCanvas({
  nodes,
  readOnly = false,
  onSelectNode,
  onPatchNode,
  onQuickAdd,
  onUndo,
  onRedo,
  onAutoOrganize,
}: MobileBoardCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [viewMode, setViewMode] = useState<"canvas" | "list">("canvas");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);
  const [quickAddPos, setQuickAddPos] = useState<{ x: number; y: number } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const cameraRef = useRef<Camera>({ x: 40, y: 40, zoom: 0.85 });
  const velocityRef = useRef({ vx: 0, vy: 0 });
  const inertiaRafRef = useRef(0);
  const drawRef = useRef<() => void>(() => {});

  const pointersRef = useRef(new Map<number, { x: number; y: number; startX: number; startY: number }>());
  const gestureStartTimeRef = useRef(0);
  const maxPointersRef = useRef(0);
  const movedDuringGestureRef = useRef(false);
  const lastMoveTimeRef = useRef(0);
  const lastPinchRef = useRef<{ dist: number; cx: number; cy: number } | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flashToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 1800);
  }, []);

  const filteredNodes = useMemo(() => {
    const q = foldForSearch(searchQuery.trim());
    if (!q) return nodes;
    const terms = q.split(/\s+/).filter(Boolean);
    return nodes
      .map((node) => {
        const haystack = foldForSearch(`${node.title} ${getNodePreviewText(node)} ${node.tags.join(" ")}`);
        let score = 0;
        for (const term of terms) {
          if (haystack.includes(term)) score += 1;
        }
        return { node, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.node);
  }, [nodes, searchQuery]);

  const activeNode = useMemo(
    () => (activeNodeId ? nodes.find((n) => n.id === activeNodeId) ?? null : null),
    [activeNodeId, nodes],
  );

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    const isLowPower = document.documentElement.classList.contains("low-power");
    const dpr = Math.min(window.devicePixelRatio || 1, isLowPower ? 1.5 : 2);

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bg = readToken("--vc-canvas-bg", "#0b0f19");
    const dotColor = readToken("--vc-dot", "rgba(148,163,184,0.22)");
    const surface = readToken("--vc-surface", "#0f172a");
    const border = readToken("--vc-border", "rgba(51,65,85,0.72)");
    const textPrimary = readToken("--vc-text", "#f8fafc");
    const textMuted = readToken("--vc-text-muted", "#94a3b8");
    const accent = readToken("--vc-accent", "#38bdf8");

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const cam = cameraRef.current;

    // Lightweight dot grid
    const gridWorld = 48;
    const stepPx = gridWorld * cam.zoom;
    if (stepPx >= 14) {
      ctx.fillStyle = dotColor;
      const offsetX = ((cam.x % stepPx) + stepPx) % stepPx;
      const offsetY = ((cam.y % stepPx) + stepPx) % stepPx;
      for (let gx = offsetX; gx < width; gx += stepPx) {
        for (let gy = offsetY; gy < height; gy += stepPx) {
          ctx.fillRect(gx - 1, gy - 1, 2, 2);
        }
      }
    }

    // World transform
    ctx.save();
    ctx.translate(cam.x, cam.y);
    ctx.scale(cam.zoom, cam.zoom);

    const sorted = [...filteredNodes].sort((a, b) => a.zIndex - b.zIndex);
    const viewMinX = -cam.x / cam.zoom - 40;
    const viewMinY = -cam.y / cam.zoom - 40;
    const viewMaxX = (width - cam.x) / cam.zoom + 40;
    const viewMaxY = (height - cam.y) / cam.zoom + 40;

    for (const node of sorted) {
      if (
        node.x + node.width < viewMinX ||
        node.x > viewMaxX ||
        node.y + node.height < viewMinY ||
        node.y > viewMaxY
      ) {
        continue;
      }

      const isSelected = node.id === activeNodeId;
      drawRoundedRect(ctx, node.x, node.y, node.width, node.height, 14);
      ctx.fillStyle = node.type === "frame" ? "rgba(56,189,248,0.06)" : surface;
      ctx.fill();
      ctx.lineWidth = isSelected ? 2.5 / cam.zoom : 1.25 / cam.zoom;
      ctx.strokeStyle = isSelected ? accent : node.color || border;
      ctx.stroke();

      // Colored accent bar
      ctx.fillStyle = node.color || accent;
      drawRoundedRect(ctx, node.x + 10, node.y + 10, Math.min(36, node.width - 20), 4, 2);
      ctx.fill();

      // Skip text rendering when zoomed very far out (LOD)
      if (cam.zoom >= 0.35) {
        ctx.fillStyle = textPrimary;
        ctx.font = "600 13px Inter, system-ui, sans-serif";
        ctx.textBaseline = "top";
        const titleText = (node.title || node.type).slice(0, 28);
        ctx.fillText(titleText, node.x + 12, node.y + 22, Math.max(20, node.width - 24));

        if (cam.zoom >= 0.52) {
          ctx.fillStyle = textMuted;
          ctx.font = "400 11px Inter, system-ui, sans-serif";
          const body = getNodePreviewText(node).replace(/\s+/g, " ").slice(0, 64);
          ctx.fillText(body, node.x + 12, node.y + 44, Math.max(20, node.width - 24));
        }
      }
    }

    ctx.restore();
  }, [activeNodeId, filteredNodes]);

  drawRef.current = renderCanvas;

  useEffect(() => {
    if (viewMode !== "canvas") return;
    renderCanvas();
    const onResize = () => drawRef.current();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [renderCanvas, viewMode]);

  useEffect(() => {
    return () => {
      if (inertiaRafRef.current) window.cancelAnimationFrame(inertiaRafRef.current);
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    };
  }, []);

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const sx = clientX - (rect?.left ?? 0);
    const sy = clientY - (rect?.top ?? 0);
    const cam = cameraRef.current;
    return {
      x: (sx - cam.x) / cam.zoom,
      y: (sy - cam.y) / cam.zoom,
      sx,
      sy,
    };
  }, []);

  const hitTestNode = useCallback(
    (worldX: number, worldY: number): CanvasNode | null => {
      const sorted = [...filteredNodes].sort((a, b) => b.zIndex - a.zIndex);
      for (const node of sorted) {
        if (
          worldX >= node.x &&
          worldX <= node.x + node.width &&
          worldY >= node.y &&
          worldY <= node.y + node.height
        ) {
          return node;
        }
      }
      return null;
    },
    [filteredNodes],
  );

  const fitView = useCallback(() => {
    const container = containerRef.current;
    if (!container || filteredNodes.length === 0) {
      cameraRef.current = { x: 40, y: 40, zoom: 0.9 };
      drawRef.current();
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of filteredNodes) {
      minX = Math.min(minX, node.x);
      minY = Math.min(minY, node.y);
      maxX = Math.max(maxX, node.x + node.width);
      maxY = Math.max(maxY, node.y + node.height);
    }
    const rect = container.getBoundingClientRect();
    const bw = Math.max(100, maxX - minX);
    const bh = Math.max(100, maxY - minY);
    const zoom = Math.min(1.5, Math.max(0.25, Math.min((rect.width - 48) / bw, (rect.height - 96) / bh)));
    cameraRef.current = {
      x: rect.width / 2 - ((minX + maxX) / 2) * zoom,
      y: rect.height / 2 - ((minY + maxY) / 2) * zoom,
      zoom,
    };
    drawRef.current();
  }, [filteredNodes]);

  const startInertia = useCallback(() => {
    const step = () => {
      const vel = velocityRef.current;
      vel.vx *= 0.91;
      vel.vy *= 0.91;
      if (Math.hypot(vel.vx, vel.vy) < 0.25) {
        inertiaRafRef.current = 0;
        return;
      }
      cameraRef.current.x += vel.vx;
      cameraRef.current.y += vel.vy;
      drawRef.current();
      inertiaRafRef.current = window.requestAnimationFrame(step);
    };
    if (inertiaRafRef.current) window.cancelAnimationFrame(inertiaRafRef.current);
    inertiaRafRef.current = window.requestAnimationFrame(step);
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      if (inertiaRafRef.current) {
        window.cancelAnimationFrame(inertiaRafRef.current);
        inertiaRafRef.current = 0;
      }
      const now = performance.now();
      const map = pointersRef.current;
      if (map.size === 0) {
        gestureStartTimeRef.current = now;
        maxPointersRef.current = 1;
        movedDuringGestureRef.current = false;
      } else {
        maxPointersRef.current = Math.max(maxPointersRef.current, map.size + 1);
        cancelLongPress();
      }
      map.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY });
      lastMoveTimeRef.current = now;
      velocityRef.current = { vx: 0, vy: 0 };

      if (map.size === 1 && !readOnly) {
        const startX = e.clientX;
        const startY = e.clientY;
        longPressTimerRef.current = setTimeout(() => {
          const pt = screenToWorld(startX, startY);
          setQuickAddPos({ x: Math.round(pt.x), y: Math.round(pt.y) });
          if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
            navigator.vibrate(15);
          }
        }, 480);
      } else if (map.size === 2) {
        const pts = Array.from(map.values());
        const p1 = pts[0];
        const p2 = pts[1];
        if (p1 && p2) {
          lastPinchRef.current = {
            dist: Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
            cx: (p1.x + p2.x) / 2,
            cy: (p1.y + p2.y) / 2,
          };
        }
      }
    },
    [cancelLongPress, readOnly, screenToWorld],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const map = pointersRef.current;
      const prev = map.get(e.pointerId);
      if (!prev) return;

      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      if (Math.hypot(e.clientX - prev.startX, e.clientY - prev.startY) > 10) {
        movedDuringGestureRef.current = true;
        cancelLongPress();
      }
      map.set(e.pointerId, { ...prev, x: e.clientX, y: e.clientY });

      const now = performance.now();
      const dt = Math.max(1, now - lastMoveTimeRef.current);
      lastMoveTimeRef.current = now;

      if (map.size === 1) {
        cameraRef.current.x += dx;
        cameraRef.current.y += dy;
        velocityRef.current = { vx: (dx / dt) * 16, vy: (dy / dt) * 16 };
        drawRef.current();
      } else if (map.size === 2) {
        const pts = Array.from(map.values());
        const p1 = pts[0];
        const p2 = pts[1];
        const prevPinch = lastPinchRef.current;
        if (p1 && p2 && prevPinch) {
          const dist = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
          const cx = (p1.x + p2.x) / 2;
          const cy = (p1.y + p2.y) / 2;
          const rect = canvasRef.current?.getBoundingClientRect();
          const anchorX = cx - (rect?.left ?? 0);
          const anchorY = cy - (rect?.top ?? 0);

          const scale = dist / prevPinch.dist;
          const cam = cameraRef.current;
          const nextZoom = Math.min(3.5, Math.max(0.2, cam.zoom * scale));
          const ratio = nextZoom / cam.zoom;
          cam.x = anchorX - (anchorX - cam.x) * ratio + (cx - prevPinch.cx);
          cam.y = anchorY - (anchorY - cam.y) * ratio + (cy - prevPinch.cy);
          cam.zoom = nextZoom;

          lastPinchRef.current = { dist, cx, cy };
          drawRef.current();
        }
      }
    },
    [cancelLongPress],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      cancelLongPress();
      const map = pointersRef.current;
      map.delete(e.pointerId);

      if (map.size < 2) {
        lastPinchRef.current = null;
      }

      if (map.size === 0) {
        const elapsed = performance.now() - gestureStartTimeRef.current;
        const maxP = maxPointersRef.current;
        const moved = movedDuringGestureRef.current;

        if (!moved && elapsed < 320) {
          if (maxP === 2) {
            onUndo?.();
            flashToast("Undo");
          } else if (maxP === 3) {
            onRedo?.();
            flashToast("Redo");
          } else if (maxP === 1) {
            const world = screenToWorld(e.clientX, e.clientY);
            const hit = hitTestNode(world.x, world.y);
            if (hit) {
              setActiveNodeId(hit.id);
              onSelectNode?.(hit);
            } else {
              setActiveNodeId(null);
            }
          }
        } else if (moved && maxP === 1) {
          startInertia();
        }
      }
    },
    [cancelLongPress, flashToast, hitTestNode, onRedo, onSelectNode, onUndo, screenToWorld, startInertia],
  );

  return (
    <div className="flex flex-col h-full w-full min-h-0 bg-[var(--vc-bg)] text-[var(--vc-text)]">
      {/* Compact Search + View Switcher Bar */}
      <div className="shrink-0 flex items-center gap-2 px-3 py-2 border-b border-[var(--vc-border)] bg-[var(--vc-surface)]">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-4 h-4 text-[var(--vc-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search cards offline…"
            aria-label="Search cards offline"
            className="w-full min-h-[44px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] pl-9 pr-8 text-sm text-[var(--vc-text)] placeholder:text-[var(--vc-text-muted)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-full text-[var(--vc-text-muted)]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setViewMode((prev) => (prev === "canvas" ? "list" : "canvas"))}
          aria-label={viewMode === "canvas" ? "Switch to List View" : "Switch to Canvas View"}
          className="min-w-[44px] min-h-[44px] px-2.5 inline-flex items-center justify-center gap-1 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-xs font-medium shrink-0"
        >
          {viewMode === "canvas" ? <List className="w-4 h-4" /> : <LayoutGrid className="w-4 h-4" />}
        </button>

        {onAutoOrganize && !readOnly && (
          <button
            type="button"
            onClick={() => {
              onAutoOrganize();
              flashToast("Organized");
            }}
            aria-label="Auto-organize board"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-accent)] shrink-0"
          >
            <Sparkles className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Canvas or Accessible List View */}
      {viewMode === "canvas" ? (
        <div ref={containerRef} className="relative flex-1 min-h-0 overflow-hidden touch-none">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="block w-full h-full touch-none"
            aria-label="Mobile spatial board canvas. Pan with one finger, pinch to zoom, long press to add."
          />

          {/* Compact floating action controls */}
          <div className="absolute right-3 bottom-3 flex flex-col gap-2">
            {onUndo && (
              <button
                type="button"
                onClick={onUndo}
                aria-label="Undo"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full border border-[var(--vc-border-strong)] bg-[var(--vc-surface-glass)] text-[var(--vc-text)] shadow-[var(--vc-shadow-glass)]"
              >
                <Undo2 className="w-4 h-4" />
              </button>
            )}
            {onRedo && (
              <button
                type="button"
                onClick={onRedo}
                aria-label="Redo"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full border border-[var(--vc-border-strong)] bg-[var(--vc-surface-glass)] text-[var(--vc-text)] shadow-[var(--vc-shadow-glass)]"
              >
                <Redo2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={fitView}
              aria-label="Fit board to screen"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full border border-[var(--vc-border-strong)] bg-[var(--vc-surface-glass)] text-[var(--vc-text)] shadow-[var(--vc-shadow-glass)]"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            {!readOnly && onQuickAdd && (
              <button
                type="button"
                onClick={() => {
                  const pt = screenToWorld(window.innerWidth / 2, window.innerHeight / 2);
                  setQuickAddPos({ x: Math.round(pt.x), y: Math.round(pt.y) });
                }}
                aria-label="Quick add card"
                className="min-w-[48px] min-h-[48px] inline-flex items-center justify-center rounded-full bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] shadow-[var(--vc-shadow-popover)]"
              >
                <Plus className="w-5 h-5" />
              </button>
            )}
          </div>

          {toastMsg && (
            <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full border border-[var(--vc-border-strong)] bg-[var(--vc-surface-popover)] px-3 py-1 text-xs font-semibold shadow-[var(--vc-shadow-glass)]">
              {toastMsg}
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
          {filteredNodes.length === 0 ? (
            <div className="rounded-[var(--vc-radius-lg)] border border-dashed border-[var(--vc-border)] p-6 text-center text-sm text-[var(--vc-text-muted)]">
              No matching cards found.
            </div>
          ) : (
            filteredNodes.map((node) => (
              <button
                key={node.id}
                type="button"
                onClick={() => {
                  setActiveNodeId(node.id);
                  onSelectNode?.(node);
                }}
                className="w-full min-h-[56px] text-left rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-3.5 py-2.5 flex items-start gap-3 hover:bg-[var(--vc-surface-hover)]"
              >
                <span
                  className="mt-1 h-3 w-3 rounded-full shrink-0"
                  style={{ backgroundColor: node.color || "var(--vc-accent)" }}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold truncate">{node.title || node.type}</div>
                  <div className="text-xs text-[var(--vc-text-muted)] line-clamp-2 mt-0.5">
                    {getNodePreviewText(node)}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      )}

      {/* Card Detail Bottom Sheet */}
      <MobileBottomSheet
        open={activeNode !== null}
        title={activeNode?.title || activeNode?.type || "Card"}
        subtitle={activeNode ? `${activeNode.type} • ${activeNode.tags.join(", ") || "No tags"}` : undefined}
        onClose={() => setActiveNodeId(null)}
      >
        {activeNode && (
          <div className="space-y-3 text-sm">
            {onPatchNode && !readOnly && (
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--vc-text-muted)]">Title</span>
                <input
                  type="text"
                  value={activeNode.title}
                  onChange={(e) => onPatchNode(activeNode.id, { title: e.target.value })}
                  className="w-full min-h-[44px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 text-sm"
                />
              </label>
            )}
            {activeNode.type === "sticky" && (
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--vc-text-muted)]">Note</span>
                <textarea
                  rows={4}
                  readOnly={readOnly || !onPatchNode}
                  value={activeNode.text}
                  onChange={(e) =>
                    onPatchNode?.(activeNode.id, { text: e.target.value } as Partial<CanvasNode>)
                  }
                  className="w-full rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3 text-sm"
                />
              </label>
            )}
            {activeNode.type === "markdown" && (
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--vc-text-muted)]">Markdown</span>
                <textarea
                  rows={6}
                  readOnly={readOnly || !onPatchNode}
                  value={activeNode.markdown}
                  onChange={(e) =>
                    onPatchNode?.(activeNode.id, { markdown: e.target.value } as Partial<CanvasNode>)
                  }
                  className="w-full font-mono rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3 text-xs"
                />
              </label>
            )}
            {activeNode.type !== "sticky" && activeNode.type !== "markdown" && (
              <p className="rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3 text-xs text-[var(--vc-text-muted)] whitespace-pre-wrap">
                {getNodePreviewText(activeNode)}
              </p>
            )}
          </div>
        )}
      </MobileBottomSheet>

      {/* Long-Press Quick Add Sheet */}
      <MobileBottomSheet
        open={quickAddPos !== null}
        title="Add to Board"
        subtitle={quickAddPos ? `Position (${quickAddPos.x}, ${quickAddPos.y})` : undefined}
        onClose={() => setQuickAddPos(null)}
      >
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => {
              if (quickAddPos) onQuickAdd?.("sticky", quickAddPos.x, quickAddPos.y);
              setQuickAddPos(null);
            }}
            className="min-h-[84px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-xs font-semibold"
          >
            <StickyNote className="w-5 h-5 text-[var(--vc-warning)]" />
            <span>Sticky</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (quickAddPos) onQuickAdd?.("checklist", quickAddPos.x, quickAddPos.y);
              setQuickAddPos(null);
            }}
            className="min-h-[84px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-xs font-semibold"
          >
            <CheckSquare className="w-5 h-5 text-[var(--vc-success)]" />
            <span>Checklist</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (quickAddPos) onQuickAdd?.("markdown", quickAddPos.x, quickAddPos.y);
              setQuickAddPos(null);
            }}
            className="min-h-[84px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-xs font-semibold"
          >
            <FileText className="w-5 h-5 text-[var(--vc-accent)]" />
            <span>Note</span>
          </button>
        </div>
      </MobileBottomSheet>
    </div>
  );
}
