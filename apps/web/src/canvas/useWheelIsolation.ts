"use client";

import type React from "react";
import { useEffect, useRef } from "react";

export type WheelMode = "pan" | "zoom";

export interface UseWheelIsolationOptions {
  containerRef: React.RefObject<HTMLElement | null>;
  enabled?: boolean;
  wheelMode?: WheelMode;
  onZoom: (event: WheelEvent) => void;
  onPan: (event: WheelEvent) => void;
}

const SCROLLABLE_OVERFLOW_VALUES = new Set(["auto", "scroll", "overlay"]);

/**
 * Walks up from `target` toward `boundary` (exclusive) and returns the first
 * ancestor that should consume the wheel event instead of the canvas:
 *  - any element explicitly tagged with `data-wheel-trap="true"`, OR
 *  - any element with scrollable overflow (`auto` | `scroll` | `overlay`)
 *    that can scroll along the active wheel delta axis.
 */
export function findScrollableAncestor(
  target: EventTarget | null,
  boundary: HTMLElement,
  deltaX: number,
  deltaY: number
): HTMLElement | null {
  if (!(target instanceof Node)) return null;
  let current: HTMLElement | null =
    target instanceof HTMLElement ? target : target.parentElement;

  while (current && current !== boundary) {
    if (current.getAttribute("data-wheel-trap") === "true") {
      return current;
    }

    const style = window.getComputedStyle(current);
    const canScrollY =
      SCROLLABLE_OVERFLOW_VALUES.has(style.overflowY) &&
      current.scrollHeight > current.clientHeight + 1;
    const canScrollX =
      SCROLLABLE_OVERFLOW_VALUES.has(style.overflowX) &&
      current.scrollWidth > current.clientWidth + 1;

    if (deltaY !== 0 && canScrollY) {
      return current;
    }
    if (deltaX !== 0 && canScrollX) {
      return current;
    }

    current = current.parentElement;
  }

  return null;
}

/**
 * Attaches a native non-passive `wheel` listener to `containerRef` so pinch
 * zoom (`ctrlKey`/`metaKey`) always zooms smoothly without passive-listener
 * console errors, while allowing scrollable/wheel-trapped descendants to
 * handle non-pinch scrolling natively.
 */
export function useWheelIsolation({
  containerRef,
  enabled = true,
  wheelMode = "pan",
  onZoom,
  onPan,
}: UseWheelIsolationOptions): void {
  const onZoomRef = useRef(onZoom);
  const onPanRef = useRef(onPan);
  const wheelModeRef = useRef<WheelMode>(wheelMode);

  onZoomRef.current = onZoom;
  onPanRef.current = onPan;
  wheelModeRef.current = wheelMode;

  useEffect(() => {
    if (!enabled) return;
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (event: WheelEvent) => {
      const isPinch = event.ctrlKey || event.metaKey;

      if (!isPinch) {
        const scrollable = findScrollableAncestor(
          event.target,
          el,
          event.deltaX,
          event.deltaY
        );
        if (scrollable) {
          return;
        }
      }

      event.preventDefault();

      if (isPinch || wheelModeRef.current === "zoom") {
        onZoomRef.current(event);
      } else {
        onPanRef.current(event);
      }
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", handleWheel);
    };
  }, [containerRef, enabled]);
}
