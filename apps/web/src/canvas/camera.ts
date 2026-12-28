import type { CameraState, Point2D } from "../workers/engine-types";

export type { CameraState, Point2D };

export interface ViewportRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 4.0;
/** Below this zoom level, DOM cards switch to lightweight Canvas2D LOD placeholders */
export const DOM_LOD_THRESHOLD = 0.28;
/** Maximum DOM overlays mounted simultaneously in standard mode */
export const MAX_MOUNTED_DOM_NODES = 120;
/** Maximum DOM overlays mounted simultaneously in Low-Power mode */
export const LOW_POWER_MAX_MOUNTED_DOM_NODES = 40;

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** Transforms a world-space coordinate into CSS screen pixels. */
export function worldToScreen(world: Point2D, cam: CameraState): Point2D {
  const z = clampZoom(cam.zoom);
  return {
    x: (world.x - cam.x) * z,
    y: (world.y - cam.y) * z,
  };
}

/** Transforms a CSS screen pixel coordinate into infinite world space. */
export function screenToWorld(screen: Point2D, cam: CameraState): Point2D {
  const z = clampZoom(cam.zoom);
  return {
    x: screen.x / z + cam.x,
    y: screen.y / z + cam.y,
  };
}

/** Computes the visible world-space AABB with optional overscan margin (in screen px). */
export function getVisibleWorldBounds(
  cam: CameraState,
  viewportWidth: number,
  viewportHeight: number,
  overscanPx = 120
): ViewportRect {
  const tl = screenToWorld({ x: -overscanPx, y: -overscanPx }, cam);
  const br = screenToWorld({ x: viewportWidth + overscanPx, y: viewportHeight + overscanPx }, cam);
  return {
    minX: tl.x,
    minY: tl.y,
    maxX: br.x,
    maxY: br.y,
  };
}

/** Zooms around a fixed screen-space focal point (e.g., mouse cursor) without drift. */
export function zoomAtPoint(
  cam: CameraState,
  screenPoint: Point2D,
  zoomFactor: number
): CameraState {
  const safeFactor = Number.isFinite(zoomFactor) && zoomFactor > 0 ? zoomFactor : 1;
  const nextZoom = clampZoom(cam.zoom * safeFactor);
  const worldBefore = screenToWorld(screenPoint, cam);
  return {
    x: worldBefore.x - screenPoint.x / nextZoom,
    y: worldBefore.y - screenPoint.y / nextZoom,
    zoom: nextZoom,
  };
}

/** Pans the camera by a screen-space delta. */
export function panByScreenDelta(cam: CameraState, dx: number, dy: number): CameraState {
  const z = clampZoom(cam.zoom);
  return {
    x: cam.x - dx / z,
    y: cam.y - dy / z,
    zoom: z,
  };
}

/** Computes a camera centering a world coordinate in the viewport (Follow-Me math). */
export function followPeerCameraLocal(
  peerWorldX: number,
  peerWorldY: number,
  viewportWidth: number,
  viewportHeight: number,
  zoom: number
): CameraState {
  const z = clampZoom(zoom);
  return {
    x: peerWorldX - viewportWidth / (2 * z),
    y: peerWorldY - viewportHeight / (2 * z),
    zoom: z,
  };
}

/** Computes a target camera state that frames a world rectangle with padding. */
export function computeFitCamera(
  bounds: ViewportRect,
  viewportWidth: number,
  viewportHeight: number,
  paddingPx = 80
): CameraState {
  const bw = Math.max(bounds.maxX - bounds.minX, 1);
  const bh = Math.max(bounds.maxY - bounds.minY, 1);
  const availW = Math.max(viewportWidth - paddingPx * 2, 100);
  const availH = Math.max(viewportHeight - paddingPx * 2, 100);
  const zoom = clampZoom(Math.min(availW / bw, availH / bh, 1.5));
  const cx = (bounds.minX + bounds.maxX) * 0.5;
  const cy = (bounds.minY + bounds.maxY) * 0.5;
  return {
    x: cx - viewportWidth / (2 * zoom),
    y: cy - viewportHeight / (2 * zoom),
    zoom,
  };
}

/** Ease-out cubic interpolation for smooth spatial flyTo animations. */
export function lerpCamera(from: CameraState, to: CameraState, t: number): CameraState {
  const eased = 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
  return {
    x: from.x + (to.x - from.x) * eased,
    y: from.y + (to.y - from.y) * eased,
    zoom: clampZoom(from.zoom + (to.zoom - from.zoom) * eased),
  };
}
