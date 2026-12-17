export interface CameraState {
  /** World-space X coordinate at the top-left of the viewport */
  x: number;
  /** World-space Y coordinate at the top-left of the viewport */
  y: number;
  /** Zoom scale factor (1.0 = 100%) */
  zoom: number;
}

export interface Point2D {
  x: number;
  y: number;
}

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
/** Maximum DOM overlays mounted simultaneously even when zoomed out over dense clusters */
export const MAX_MOUNTED_DOM_NODES = 160;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** Transforms a world-space coordinate into CSS screen pixels. */
export function worldToScreen(world: Point2D, cam: CameraState): Point2D {
  return {
    x: (world.x - cam.x) * cam.zoom,
    y: (world.y - cam.y) * cam.zoom,
  };
}

/** Transforms a CSS screen pixel coordinate into infinite world space. */
export function screenToWorld(screen: Point2D, cam: CameraState): Point2D {
  return {
    x: screen.x / cam.zoom + cam.x,
    y: screen.y / cam.zoom + cam.y,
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
  const nextZoom = clampZoom(cam.zoom * zoomFactor);
  const worldBefore = screenToWorld(screenPoint, cam);
  return {
    x: worldBefore.x - screenPoint.x / nextZoom,
    y: worldBefore.y - screenPoint.y / nextZoom,
    zoom: nextZoom,
  };
}

/** Pans the camera by a screen-space delta. */
export function panByScreenDelta(cam: CameraState, dx: number, dy: number): CameraState {
  return {
    ...cam,
    x: cam.x - dx / cam.zoom,
    y: cam.y - dy / cam.zoom,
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
    zoom: from.zoom + (to.zoom - from.zoom) * eased,
  };
}
