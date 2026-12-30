export * from "./engine-types";

import type {
  BatchEdgeRequest,
  BatchEdgeResult,
  BoardAnalytics,
  BoardTopoResult,
  CameraSpringResult,
  CameraState,
  CueEngineRuleInput,
  CueMatchResult,
  DataFlowNode,
  DataFlowUpdate,
  DataFlowV2Edge,
  DataFlowV2Node,
  DataFlowV2Result,
  ExprEvalResult,
  FormulaEvalResult,
  GamificationInput,
  GamificationState,
  InkPoint,
  InkProcessResult,
  LayoutEdgeInput,
  LayoutNodeInput,
  LayoutPosition,
  PinchCameraResult,
  Point2D,
  RecognizedShape,
  RoutedConnector,
  SearchDocument,
  SearchHit,
  SnapGuidesOutput,
  SpatialDiffBatch,
  SpatialDiffSummary,
  SpatialRect,
  SwipeGesture,
  TaskSummaryInput,
  WorldBounds,
} from "./engine-types";

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

export const MAX_RESTARTS = 3;
export const INIT_RPC_TIMEOUT_MS = 6_000;
export const DEFAULT_RPC_TIMEOUT_MS = 8_000;

const DEFAULT_SPRING_STIFFNESS = 180.0;
const DEFAULT_SPRING_DAMPING = 26.832815729997478; // 2 * sqrt(180)

/**
 * Mandatory Rust/WASM RPC client communicating with `spatial.worker.ts` off the main thread.
 * Includes crash recovery (`worker.onerror` / `worker.onmessageerror`) and per-RPC timeouts
 * rejecting all pending RPCs immediately and restarting up to `MAX_RESTARTS` times.
 */
export class SpatialWorkerClient {
  public readonly backend = "rust-wasm" as const;
  public onRestart?: () => void;

  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingCall>();
  private restartCount = 0;
  private destroyed = false;
  private initialized = false;

  constructor() {
    if (typeof Worker !== "undefined") {
      this.spawnWorker();
    }
  }

  private spawnWorker(): void {
    if (this.destroyed || typeof Worker === "undefined") return;
    const worker = new Worker(new URL("./spatial.worker.ts", import.meta.url), {
      type: "module",
    });

    worker.onmessage = (event: MessageEvent) => {
      const data = event.data as {
        id: number;
        ok: boolean;
        result: unknown;
        error?: string;
      };
      const call = this.pending.get(data.id);
      if (!call) return;
      this.pending.delete(data.id);
      if (call.timer !== null) {
        clearTimeout(call.timer);
      }
      if (data.ok) {
        call.resolve(data.result);
      } else {
        call.reject(new Error(data.error ?? "Spatial worker error"));
      }
    };

    worker.onerror = (event: ErrorEvent) => {
      const msg = event?.message ? `Spatial worker crashed: ${event.message}` : "Spatial worker crashed";
      this.handleWorkerCrash(new Error(msg));
    };

    worker.onmessageerror = () => {
      this.handleWorkerCrash(new Error("Spatial worker message deserialization failed"));
    };

    this.worker = worker;
  }

  private rejectAllPending(error: Error): void {
    if (this.pending.size === 0) return;
    const entries = Array.from(this.pending.values());
    this.pending.clear();
    for (const call of entries) {
      if (call.timer !== null) {
        clearTimeout(call.timer);
      }
      call.reject(error);
    }
  }

  private handleWorkerCrash(error: Error): void {
    const crashed = this.worker;
    this.worker = null;
    try {
      crashed?.terminate();
    } catch {
      // ignore termination errors on already-dead worker
    }
    this.rejectAllPending(error);

    if (this.destroyed) return;
    if (this.restartCount < MAX_RESTARTS) {
      this.restartCount += 1;
      this.spawnWorker();
      if (this.initialized && this.worker) {
        void this.rpc<{ backend: "rust-wasm" }>({ type: "init" }, INIT_RPC_TIMEOUT_MS)
          .then(() => {
            if (!this.destroyed) {
              this.onRestart?.();
            }
          })
          .catch(() => {
            // Subsequent crash/error handler or caller handles failure
          });
      }
    }
  }

  public getRestartCount(): number {
    return this.restartCount;
  }

  private rpc<T>(
    payload: Record<string, unknown>,
    timeoutMs: number = DEFAULT_RPC_TIMEOUT_MS
  ): Promise<T> {
    if (this.destroyed) {
      return Promise.reject(new Error("Spatial worker client has been destroyed"));
    }
    if (!this.worker) {
      return Promise.reject(new Error("Rust/WASM spatial worker unavailable"));
    }
    const id = this.nextId++;
    const rpcType = typeof payload.type === "string" ? payload.type : "unknown";
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        const call = this.pending.get(id);
        if (!call) return;
        this.pending.delete(id);
        call.reject(new Error(`Spatial worker RPC "${rpcType}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
        timer,
      });
      this.worker!.postMessage({ id, ...payload });
    });
  }

  public async init(): Promise<"rust-wasm"> {
    const res = await this.rpc<{ backend: "rust-wasm" }>({ type: "init" }, INIT_RPC_TIMEOUT_MS);
    this.initialized = true;
    return res.backend;
  }

  public async bulkLoad(rects: SpatialRect[]): Promise<void> {
    await this.rpc({ type: "bulkLoad", rects });
  }

  public async upsertRect(
    idKey: string,
    x: number,
    y: number,
    width: number,
    height: number,
    zIndex: number
  ): Promise<void> {
    await this.rpc({ type: "upsertRect", idKey, x, y, width, height, zIndex });
  }

  public async removeRect(idKey: string): Promise<boolean> {
    return this.rpc<boolean>({ type: "removeRect", idKey });
  }

  public async viewportCull(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ): Promise<string[]> {
    return this.rpc<string[]>({ type: "viewportCull", minX, minY, maxX, maxY });
  }

  public async hitTest(x: number, y: number): Promise<string | null> {
    return this.rpc<string | null>({ type: "hitTest", x, y });
  }

  public async worldBounds(): Promise<WorldBounds | null> {
    return this.rpc<WorldBounds | null>({ type: "worldBounds" });
  }

  public async routeConnector(
    fromId: string,
    toId: string,
    fromSide: string,
    toSide: string,
    stubMargin = 24
  ): Promise<RoutedConnector | null> {
    return this.rpc<RoutedConnector | null>({
      type: "routeConnector",
      fromId,
      toId,
      fromSide,
      toSide,
      stubMargin,
    });
  }

  /** Routes all orthogonal edges in a single Worker/Rust-WASM batch call. */
  public async routeEdgesBatch(edges: BatchEdgeRequest[]): Promise<BatchEdgeResult[]> {
    if (edges.length === 0) return [];
    return this.rpc<BatchEdgeResult[]>({ type: "routeEdgesBatch", edges });
  }

  /** Arrow- & label-aware DAG auto-organize running in Rust/WASM off the main thread. */
  public async autoOrganizeDag(
    nodes: LayoutNodeInput[],
    edges: LayoutEdgeInput[],
    baseGapX = 96,
    baseGapY = 36
  ): Promise<LayoutPosition[]> {
    if (nodes.length === 0) return [];
    return this.rpc<LayoutPosition[]>({
      type: "autoOrganizeDag",
      nodes,
      edges,
      baseGapX,
      baseGapY,
    });
  }

  public async alignNodes(nodes: LayoutNodeInput[], mode: string): Promise<LayoutPosition[]> {
    if (nodes.length < 2) return [];
    return this.rpc<LayoutPosition[]>({ type: "alignNodes", nodes, mode });
  }

  public async distributeNodes(nodes: LayoutNodeInput[], axis: string): Promise<LayoutPosition[]> {
    if (nodes.length < 3) return [];
    return this.rpc<LayoutPosition[]>({ type: "distributeNodes", nodes, axis });
  }

  public async computeSnapGuides(
    dragX: number,
    dragY: number,
    dragW: number,
    dragH: number,
    siblings: LayoutNodeInput[],
    threshold = 6
  ): Promise<SnapGuidesOutput> {
    return this.rpc<SnapGuidesOutput>({
      type: "computeSnapGuides",
      dragX,
      dragY,
      dragW,
      dragH,
      siblings,
      threshold,
    });
  }

  public async processInk(
    points: InkPoint[],
    epsilon = 1.4,
    subdivisions = 4,
    baseWidth = 5
  ): Promise<InkProcessResult> {
    return this.rpc<InkProcessResult>({
      type: "processInk",
      points,
      epsilon,
      subdivisions,
      baseWidth,
    });
  }

  public async indexDocument(doc: SearchDocument): Promise<void> {
    await this.rpc({ type: "indexDocument", doc });
  }

  public async removeDocument(idKey: string): Promise<void> {
    await this.rpc({ type: "removeDocument", idKey });
  }

  public async search(query: string, limit = 12): Promise<SearchHit[]> {
    return this.rpc<SearchHit[]>({ type: "search", query, limit });
  }

  /** Pure-Rust geometric stroke recognizer (circle, rectangle, triangle, line, freehand). */
  public async recognizeShape(points: InkPoint[]): Promise<RecognizedShape> {
    return this.rpc<RecognizedShape>({ type: "recognizeShape", points });
  }

  /** Pure-Rust board analytics: connected clusters, overlaps, degree, and task health. */
  public async analyzeBoard(
    nodes: LayoutNodeInput[],
    edges: LayoutEdgeInput[],
    tasks: TaskSummaryInput[]
  ): Promise<BoardAnalytics> {
    return this.rpc<BoardAnalytics>({ type: "analyzeBoard", nodes, edges, tasks });
  }

  /** Pure-Rust iterative AABB overlap/collision resolver. */
  public async resolveOverlaps(nodes: LayoutNodeInput[], padding = 24): Promise<LayoutPosition[]> {
    if (nodes.length <= 1) return nodes.map((n) => ({ id: n.id, x: n.x, y: n.y }));
    return this.rpc<LayoutPosition[]>({ type: "resolveOverlaps", nodes, padding });
  }

  /** Pure-Rust sandboxed math expression evaluator. */
  public async evaluateExpression(expr: string): Promise<ExprEvalResult> {
    return this.rpc<ExprEvalResult>({ type: "evaluateExpression", expr });
  }

  /** Word-boundary formula lexer + recursive-descent evaluator with named variables. */
  public async evaluateFormulaWithVars(
    expr: string,
    vars: Record<string, number> = {}
  ): Promise<FormulaEvalResult> {
    return this.rpc<FormulaEvalResult>({ type: "evaluateFormulaWithVars", expr, vars });
  }

  /** Pure-Rust topological sort & cycle detector for the canvas graph. */
  public async topologicalSortBoard(
    nodes: LayoutNodeInput[],
    edges: LayoutEdgeInput[]
  ): Promise<BoardTopoResult> {
    return this.rpc<BoardTopoResult>({ type: "topologicalSortBoard", nodes, edges });
  }

  /** Incremental R-Tree diffing in Rust/WASM (`O(k log n)`). */
  public async applySpatialDiff(batch: SpatialDiffBatch): Promise<SpatialDiffSummary> {
    return this.rpc<SpatialDiffSummary>({ type: "applySpatialDiff", batch });
  }

  /** Stride-8 Float32Array render command buffer built in Rust/WASM and transferred zero-copy. */
  public async buildRenderBuffer(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    zoom: number
  ): Promise<Float32Array> {
    return this.rpc<Float32Array>({ type: "buildRenderBuffer", minX, minY, maxX, maxY, zoom });
  }

  /** Live node-to-node numeric data-flow propagation in Rust/WASM. */
  public async propagateDataFlow(
    nodes: DataFlowNode[],
    edges: LayoutEdgeInput[]
  ): Promise<DataFlowUpdate[]> {
    return this.rpc<DataFlowUpdate[]>({ type: "propagateDataFlow", nodes, edges });
  }

  /** V2 one-way / two-way data flow propagation with named variables and cycle/formula diagnostics. */
  public async propagateDataFlowV2(
    nodes: DataFlowV2Node[],
    edges: DataFlowV2Edge[],
    vars: Record<string, number> = {},
    changedNodeIds: string[] = []
  ): Promise<DataFlowV2Result> {
    return this.rpc<DataFlowV2Result>({
      type: "propagateDataFlowV2",
      nodes,
      edges,
      vars,
      changedNodeIds,
    });
  }

  /** Pure-Rust Focus XP curve, combo multiplier, and badge evaluation. */
  public async computeGamificationState(input: GamificationInput): Promise<GamificationState> {
    return this.rpc<GamificationState>({ type: "computeGamificationState", input });
  }

  /** Fixed Follow-Me camera math centering a peer's world coordinate in the viewport. */
  public async followPeerCamera(
    peerX: number,
    peerY: number,
    viewportW: number,
    viewportH: number,
    zoom: number
  ): Promise<CameraState> {
    return this.rpc<CameraState>({
      type: "followPeerCamera",
      peerX,
      peerY,
      viewportW,
      viewportH,
      zoom,
    });
  }

  /** Advances a critically damped camera spring transition in Rust/WASM. */
  public async springStepCamera(
    curr: CameraState,
    target: CameraState,
    vel: CameraState,
    dtS: number,
    stiffness = DEFAULT_SPRING_STIFFNESS,
    damping = DEFAULT_SPRING_DAMPING
  ): Promise<CameraSpringResult> {
    return this.rpc<CameraSpringResult>({
      type: "springStepCamera",
      curr,
      target,
      vel,
      dtS,
      stiffness,
      damping,
    });
  }

  /** Computes a camera framing the given world bounds within the viewport. */
  public async computeFitCamera(
    bounds: WorldBounds,
    viewportW: number,
    viewportH: number,
    paddingPx = 80
  ): Promise<CameraState> {
    return this.rpc<CameraState>({
      type: "computeFitCamera",
      bounds,
      viewportW,
      viewportH,
      paddingPx,
    });
  }

  /** Zooms around a screen pixel anchor using Rust camera math. */
  public async zoomAtPoint(
    cam: CameraState,
    screenPt: Point2D,
    factor: number
  ): Promise<CameraState> {
    return this.rpc<CameraState>({
      type: "zoomAtPoint",
      cam,
      screenX: screenPt.x,
      screenY: screenPt.y,
      factor,
    });
  }

  /** Two-finger pinch-zoom solver in Rust/WASM. */
  public async solvePinchZoom(
    p1Prev: Point2D,
    p2Prev: Point2D,
    p1Curr: Point2D,
    p2Curr: Point2D,
    camX: number,
    camY: number,
    camZoom: number,
    minZoom = 0.05,
    maxZoom = 4.0
  ): Promise<PinchCameraResult> {
    return this.rpc<PinchCameraResult>({
      type: "solvePinchZoom",
      p1PrevX: p1Prev.x,
      p1PrevY: p1Prev.y,
      p2PrevX: p2Prev.x,
      p2PrevY: p2Prev.y,
      p1CurrX: p1Curr.x,
      p1CurrY: p1Curr.y,
      p2CurrX: p2Curr.x,
      p2CurrY: p2Curr.y,
      camX,
      camY,
      camZoom,
      minZoom,
      maxZoom,
    });
  }

  /** Swipe velocity & direction classifier in Rust/WASM. */
  public async classifySwipe(dx: number, dy: number, dtMs: number): Promise<SwipeGesture> {
    return this.rpc<SwipeGesture>({ type: "classifySwipe", dx, dy, dtMs });
  }

  /** Replaces the active cue rules in the deterministic Rust/WASM Cue Engine. */
  public async loadCueRules(rules: CueEngineRuleInput[]): Promise<number> {
    return this.rpc<number>({ type: "loadCueRules", rules });
  }

  /** Matches a normalized transcript chunk against loaded cue rules (`< 0.1 ms` over 200 rules). */
  public async matchTranscriptChunk(text: string, nowMs = Date.now()): Promise<CueMatchResult[]> {
    return this.rpc<CueMatchResult[]>({ type: "matchTranscriptChunk", text, nowMs });
  }

  /** Advances the elapsed-call timer wheel and returns any due cue rules. */
  public async tickCueClock(elapsedSec: number, nowMs = Date.now()): Promise<CueMatchResult[]> {
    return this.rpc<CueMatchResult[]>({ type: "tickCueClock", elapsedSec, nowMs });
  }

  /** Resets cue cooldowns and fired timer state without unloading the rule set. */
  public async resetCueEngine(): Promise<void> {
    await this.rpc({ type: "resetCueEngine" });
  }

  public destroy(): void {
    this.destroyed = true;
    const worker = this.worker;
    this.worker = null;
    try {
      worker?.terminate();
    } catch {
      // ignore
    }
    this.rejectAllPending(new Error("Spatial worker client destroyed"));
  }
}
