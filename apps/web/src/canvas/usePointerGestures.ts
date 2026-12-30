"use client";

import type React from "react";
import { useCallback, useRef } from "react";
import {
  panByScreenDelta,
  zoomAtPoint,
  type CameraState,
  type Point2D,
} from "./camera";

export interface PinchMetrics {
  distance: number;
  midpoint: Point2D;
}

/**
 * Computes distance and midpoint between two screen-space touch points.
 */
export function computePinchState(a: Point2D, b: Point2D): PinchMetrics {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    distance: Math.hypot(dx, dy),
    midpoint: {
      x: (a.x + b.x) * 0.5,
      y: (a.y + b.y) * 0.5,
    },
  };
}

/**
 * Determines whether a touch input should be rejected for stylus palm rejection.
 */
export function shouldRejectPalmTouch(
  pointerType: string,
  stylusOnly: boolean,
  hasActivePen: boolean
): boolean {
  if (pointerType !== "touch") return false;
  return stylusOnly || hasActivePen;
}

export interface UsePointerGesturesOptions {
  camera: CameraState;
  setCamera: (updater: CameraState | ((prev: CameraState) => CameraState)) => void;
  /** When true, only stylus (`pointerType === "pen"`) is accepted for drawing/pan; touches are rejected. */
  stylusOnly?: boolean;
  /** Optional predicate returning true when pointer panning is active (e.g. hand tool / space held). */
  isPanMode?: boolean;
  /** Optional callback fired for stylus/non-pan drawing strokes. */
  onDrawPointerDown?: (screenPoint: Point2D, pressure: number, pointerType: string) => void;
}

/**
 * Reusable pointer pan, wheel zoom, 2-finger midpoint pinch-zoom, and stylus
 * (`pointerType === "pen"`) palm-rejection gesture hook.
 */
export function usePointerGestures({
  camera,
  setCamera,
  stylusOnly = false,
  isPanMode = true,
  onDrawPointerDown,
}: UsePointerGesturesOptions) {
  const activePointersRef = useRef<Map<number, { point: Point2D; pointerType: string }>>(new Map());
  const lastPinchRef = useRef<PinchMetrics | null>(null);
  const lastPanPointRef = useRef<Point2D | null>(null);
  const hasActivePenRef = useRef(false);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (shouldRejectPalmTouch(e.pointerType, stylusOnly, hasActivePenRef.current)) {
        return;
      }

      if (e.pointerType === "pen") {
        hasActivePenRef.current = true;
      }

      const point: Point2D = { x: e.clientX, y: e.clientY };
      activePointersRef.current.set(e.pointerId, { point, pointerType: e.pointerType });

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic/detached capture errors
      }

      const entries = Array.from(activePointersRef.current.values());
      const touchEntries = entries.filter((entry) => entry.pointerType === "touch");
      if (touchEntries.length === 2) {
        const p1 = touchEntries[0];
        const p2 = touchEntries[1];
        if (p1 && p2) {
          lastPinchRef.current = computePinchState(p1.point, p2.point);
          lastPanPointRef.current = null;
          return;
        }
      }

      const isMiddleButton = e.button === 1;
      if (isPanMode || isMiddleButton) {
        lastPanPointRef.current = point;
      } else if (onDrawPointerDown) {
        onDrawPointerDown(point, e.pressure || 0.5, e.pointerType);
      }
    },
    [stylusOnly, isPanMode, onDrawPointerDown]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (!activePointersRef.current.has(e.pointerId)) return;
      if (shouldRejectPalmTouch(e.pointerType, stylusOnly, hasActivePenRef.current)) {
        return;
      }

      const point: Point2D = { x: e.clientX, y: e.clientY };
      activePointersRef.current.set(e.pointerId, { point, pointerType: e.pointerType });

      const touchEntries = Array.from(activePointersRef.current.values()).filter(
        (entry) => entry.pointerType === "touch"
      );

      if (touchEntries.length === 2) {
        const p1 = touchEntries[0];
        const p2 = touchEntries[1];
        if (!p1 || !p2) return;
        const nextPinch = computePinchState(p1.point, p2.point);
        const prevPinch = lastPinchRef.current;
        lastPinchRef.current = nextPinch;

        if (prevPinch && prevPinch.distance > 4 && nextPinch.distance > 4) {
          const factor = nextPinch.distance / prevPinch.distance;
          const dx = nextPinch.midpoint.x - prevPinch.midpoint.x;
          const dy = nextPinch.midpoint.y - prevPinch.midpoint.y;
          setCamera((prev) => {
            const panned = panByScreenDelta(prev, dx, dy);
            return zoomAtPoint(panned, nextPinch.midpoint, factor);
          });
        }
        return;
      }

      const lastPan = lastPanPointRef.current;
      if (lastPan) {
        const dx = point.x - lastPan.x;
        const dy = point.y - lastPan.y;
        lastPanPointRef.current = point;
        if (dx !== 0 || dy !== 0) {
          setCamera((prev) => panByScreenDelta(prev, dx, dy));
        }
      }
    },
    [stylusOnly, setCamera]
  );

  const onPointerUpOrCancel = useCallback((e: React.PointerEvent<HTMLElement>) => {
    activePointersRef.current.delete(e.pointerId);
    const remaining = Array.from(activePointersRef.current.values());
    hasActivePenRef.current = remaining.some((entry) => entry.pointerType === "pen");

    if (remaining.length < 2) {
      lastPinchRef.current = null;
    }
    if (remaining.length === 0) {
      lastPanPointRef.current = null;
    }
  }, []);

  const onWheel = useCallback(
    (e: React.WheelEvent<HTMLElement>) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = Math.exp(-e.deltaY * 0.0022);
        const focal: Point2D = { x: e.clientX, y: e.clientY };
        setCamera((prev) => zoomAtPoint(prev, focal, factor));
      } else {
        setCamera((prev) => panByScreenDelta(prev, -e.deltaX, -e.deltaY));
      }
    },
    [setCamera]
  );

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: onPointerUpOrCancel,
    onPointerCancel: onPointerUpOrCancel,
    onWheel,
    getActivePointerCount: () => activePointersRef.current.size,
  };
}
