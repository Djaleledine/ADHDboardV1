import type {
  AnchorSide,
  CanvasEdge,
  CanvasNode,
  CanvasStroke,
  PeerAwarenessState,
} from "@velocanvas/sync";
import { useCameraStore } from "../stores/useCameraStore";
import { useModeStore } from "../stores/useModeStore";
import { useSelectionStore } from "../stores/useSelectionStore";
import { clampZoom } from "./camera";
import type { SnapGuideLine } from "./organize";
import { renderCanvasFrame } from "./renderer";
import type { CameraState, Point2D, RoutedConnector } from "../workers/engine-types";

export interface ControllerRenderInputs {
  nodesById: Map<string, CanvasNode>;
  visibleNodeIds: string[];
  edges: CanvasEdge[];
  routedEdges: Map<string, RoutedConnector>;
  strokes: CanvasStroke[];
  activeStrokePoints: { x: number; y: number; pressure: number }[] | null;
  activeStrokeColor: string;
  activeStrokeWidth: number;
  taskFocusMode: boolean;
  marquee: { startX: number; startY: number; endX: number; endY: number } | null;
  peers: PeerAwarenessState[];
  connectingFrom: { nodeId: string; side: AnchorSide } | null;
  pointerWorld: Point2D | null;
  snapGuides: SnapGuideLine[];
  renderBuffer?: Float32Array;
}

export interface CanvasEngineControllerOptions {
  onTelemetry?: (frameTimeMs: number) => void;
}

const DEFAULT_STIFFNESS = 180.0;
const DEFAULT_DAMPING = 26.832815729997478; // 2 * sqrt(180)
const MAX_SPRING_DT_S = 0.05;
const TELEMETRY_INTERVAL_MS = 500;

function stepAxis(
  pos: number,
  target: number,
  vel: number,
  dt: number,
  stiffness: number,
  damping: number
): [number, number] {
  let p = pos;
  let v = vel;
  const subSteps = 4;
  const h = dt / subSteps;
  for (let i = 0; i < subSteps; i += 1) {
    const accel = -stiffness * (p - target) - damping * v;
    v += accel * h;
    p += v * h;
  }
  if (!Number.isFinite(p) || !Number.isFinite(v)) {
    return [target, 0];
  }
  return [p, v];
}

/**
 * Imperative, React-free canvas render controller.
 * - Owns the `<canvas>` backing buffer size strictly inside `ResizeObserver` / DPR change.
 * - Schedules `requestAnimationFrame` ONLY when dirty, spring-flying, or actively animating
 *   (strictly 0 idle `rAF` calls when static or in Low-Power mode).
 * - Throttles frame-time telemetry and Low-Power rolling FPS reports to >= 500 ms.
 */
export class CanvasEngineController {
  private container: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private unsubs: Array<() => void> = [];

  private width = 1280;
  private height = 800;
  private dpr = 1;

  private dirty = false;
  private rafId: number | null = null;
  private animActive = false;
  private startTimeMs = 0;
  private lastTickMs = 0;
  private lastFrameTimeMs = 0;
  private lastTelemetryAt = 0;
  private dimmedPredicate: ((nodeId: string) => boolean) | null = null;
  private flyTarget: { target: CameraState; velocity: CameraState } | null = null;
  private readonly onTelemetry?: (frameTimeMs: number) => void;

  private inputs: ControllerRenderInputs = {
    nodesById: new Map(),
    visibleNodeIds: [],
    edges: [],
    routedEdges: new Map(),
    strokes: [],
    activeStrokePoints: null,
    activeStrokeColor: "#38bdf8",
    activeStrokeWidth: 5,
    taskFocusMode: false,
    marquee: null,
    peers: [],
    connectingFrom: null,
    pointerWorld: null,
    snapGuides: [],
    renderBuffer: undefined,
  };

  constructor(options: CanvasEngineControllerOptions = {}) {
    this.onTelemetry = options.onTelemetry;
  }

  public attach(container: HTMLElement, canvas: HTMLCanvasElement): void {
    this.detach();
    this.container = container;
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.startTimeMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    this.lastTickMs = this.startTimeMs;

    const initialRect = container.getBoundingClientRect?.();
    if (initialRect && initialRect.width > 0 && initialRect.height > 0) {
      this.applyCanvasSize(initialRect.width, initialRect.height);
    }

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver((entries) => {
        const rect = entries[0]?.contentRect;
        if (!rect) return;
        this.applyCanvasSize(rect.width, rect.height);
        this.markDirty();
      });
      this.resizeObserver.observe(container);
    }

    let prevLowPower = useModeStore.getState().lowPower;
    this.unsubs.push(
      useCameraStore.subscribe(() => {
        this.markDirty();
      }),
      useSelectionStore.subscribe(() => {
        this.markDirty();
      }),
      useModeStore.subscribe((state) => {
        if (state.lowPower !== prevLowPower) {
          prevLowPower = state.lowPower;
          this.applyCanvasSize(this.width, this.height);
        }
        this.markDirty();
      })
    );

    this.markDirty();
  }

  public detach(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
    this.dirty = false;
    this.flyTarget = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    for (const unsub of this.unsubs) {
      unsub();
    }
    this.unsubs = [];
    this.container = null;
    this.canvas = null;
    this.ctx = null;
  }

  /** Only place where `canvas.width` and `canvas.height` are assigned. */
  private applyCanvasSize(width: number, height: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    const nextDpr = useModeStore.getState().getDprCap();
    this.width = safeW;
    this.height = safeH;
    this.dpr = nextDpr;
    if (this.canvas) {
      const targetW = Math.floor(safeW * nextDpr);
      const targetH = Math.floor(safeH * nextDpr);
      if (this.canvas.width !== targetW) this.canvas.width = targetW;
      if (this.canvas.height !== targetH) this.canvas.height = targetH;
    }
    useCameraStore.getState().setViewportSize({ width: safeW, height: safeH });
  }

  public updateRenderInputs(partial: Partial<ControllerRenderInputs>): void {
    this.inputs = { ...this.inputs, ...partial };
    this.markDirty();
  }

  public setActiveAnimations(active: boolean): void {
    if (this.animActive === active) return;
    this.animActive = active;
    if (active && !useModeStore.getState().lowPower) {
      this.scheduleFrame();
    }
  }

  public setDimmedPredicate(fn: ((nodeId: string) => boolean) | null): void {
    this.dimmedPredicate = fn;
    this.markDirty();
  }

  public flyTo(target: CameraState, durationMs = 420): void {
    const safeTarget: CameraState = {
      x: Number.isFinite(target.x) ? target.x : 0,
      y: Number.isFinite(target.y) ? target.y : 0,
      zoom: clampZoom(target.zoom),
    };
    const lowPower = useModeStore.getState().lowPower;
    if (durationMs <= 0 || lowPower) {
      this.flyTarget = null;
      useCameraStore.getState().setCamera(safeTarget);
      this.markDirty();
      return;
    }
    this.flyTarget = {
      target: safeTarget,
      velocity: { x: 0, y: 0, zoom: 0 },
    };
    this.lastTickMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    this.markDirty();
  }

  public markDirty(): void {
    this.dirty = true;
    this.scheduleFrame();
  }

  public getLastFrameTimeMs(): number {
    return this.lastFrameTimeMs;
  }

  private scheduleFrame(): void {
    if (this.rafId !== null || !this.canvas || !this.ctx) return;
    if (typeof requestAnimationFrame !== "function") return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private stepSpring(nowMs: number): void {
    if (!this.flyTarget) return;
    const rawDt = (nowMs - this.lastTickMs) / 1000;
    const dt = Number.isFinite(rawDt) ? Math.min(MAX_SPRING_DT_S, Math.max(0, rawDt)) : 0;
    const curr = useCameraStore.getState().camera;
    const { target, velocity } = this.flyTarget;

    const [nx, vx] = stepAxis(curr.x, target.x, velocity.x, dt, DEFAULT_STIFFNESS, DEFAULT_DAMPING);
    const [ny, vy] = stepAxis(curr.y, target.y, velocity.y, dt, DEFAULT_STIFFNESS, DEFAULT_DAMPING);
    const [rawZ, rawVz] = stepAxis(
      curr.zoom,
      target.zoom,
      velocity.zoom,
      dt,
      DEFAULT_STIFFNESS,
      DEFAULT_DAMPING
    );
    const nz = clampZoom(rawZ);
    const vz = Math.abs(nz - rawZ) > 1e-12 ? 0 : rawVz;

    const settled =
      Math.abs(nx - target.x) < 0.05 &&
      Math.abs(ny - target.y) < 0.05 &&
      Math.abs(nz - target.zoom) < 0.001 &&
      Math.abs(vx) < 0.05 &&
      Math.abs(vy) < 0.05 &&
      Math.abs(vz) < 0.05;

    if (settled) {
      this.flyTarget = null;
      useCameraStore.getState().setCamera({ ...target });
    } else {
      this.flyTarget.velocity = { x: vx, y: vy, zoom: vz };
      useCameraStore.getState().setCamera({ x: nx, y: ny, zoom: nz });
    }
  }

  private tick = (nowMs: number): void => {
    this.rafId = null;
    if (!this.ctx || !this.canvas) return;

    this.dirty = false;
    this.stepSpring(nowMs);
    this.lastTickMs = nowMs;

    const modeState = useModeStore.getState();
    const camera = useCameraStore.getState().camera;
    const selectionState = useSelectionStore.getState();
    const lowPower = modeState.lowPower;

    const t0 = typeof performance !== "undefined" ? performance.now() : nowMs;
    renderCanvasFrame({
      ctx: this.ctx,
      width: this.width,
      height: this.height,
      dpr: this.dpr,
      camera,
      nodesById: this.inputs.nodesById,
      visibleNodeIds: this.inputs.visibleNodeIds,
      edges: this.inputs.edges,
      routedEdges: this.inputs.routedEdges,
      strokes: this.inputs.strokes,
      activeStrokePoints: this.inputs.activeStrokePoints,
      activeStrokeColor: this.inputs.activeStrokeColor,
      activeStrokeWidth: this.inputs.activeStrokeWidth,
      selectedNodeIds: selectionState.selectedIds,
      selectedEdgeId: selectionState.selectedEdgeId,
      taskFocusMode: this.inputs.taskFocusMode,
      marquee: this.inputs.marquee,
      peers: this.inputs.peers,
      connectingFrom: this.inputs.connectingFrom,
      pointerWorld: this.inputs.pointerWorld,
      animTimeSec: lowPower ? 0 : (nowMs - this.startTimeMs) / 1000,
      snapGuides: this.inputs.snapGuides,
      theme: modeState.theme,
      renderBuffer: this.inputs.renderBuffer,
      lowPower,
      dimmedPredicate: this.dimmedPredicate,
      maxMountedDomNodes: modeState.getMaxMountedDomNodes(),
    });
    const t1 = typeof performance !== "undefined" ? performance.now() : nowMs;
    const elapsed = Math.max(0, t1 - t0);
    this.lastFrameTimeMs =
      this.lastFrameTimeMs === 0 ? elapsed : this.lastFrameTimeMs * 0.85 + elapsed * 0.15;

    if (nowMs - this.lastTelemetryAt >= TELEMETRY_INTERVAL_MS) {
      this.lastTelemetryAt = nowMs;
      this.onTelemetry?.(this.lastFrameTimeMs);
      modeState.reportRollingFrameTime(this.lastFrameTimeMs, nowMs);
    }

    if (this.dirty || this.flyTarget !== null || (this.animActive && !lowPower)) {
      this.scheduleFrame();
    }
  };
}
