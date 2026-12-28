/// <reference lib="webworker" />
import type {
  BatchEdgeRequest,
  CameraState,
  CueEngineRuleInput,
  DataFlowNode,
  GamificationInput,
  InkPoint,
  LayoutEdgeInput,
  LayoutNodeInput,
  SearchDocument,
  SpatialDiffBatch,
  SpatialRect,
  TaskSummaryInput,
  WorldBounds,
} from "./engine-types";

export type WorkerRequest =
  | { id: number; type: "init" }
  | { id: number; type: "bulkLoad"; rects: SpatialRect[] }
  | { id: number; type: "upsertRect"; idKey: string; x: number; y: number; width: number; height: number; zIndex: number }
  | { id: number; type: "removeRect"; idKey: string }
  | { id: number; type: "viewportCull"; minX: number; minY: number; maxX: number; maxY: number }
  | { id: number; type: "hitTest"; x: number; y: number }
  | { id: number; type: "worldBounds" }
  | { id: number; type: "routeConnector"; fromId: string; toId: string; fromSide: string; toSide: string; stubMargin: number }
  | { id: number; type: "routeEdgesBatch"; edges: BatchEdgeRequest[] }
  | { id: number; type: "autoOrganizeDag"; nodes: LayoutNodeInput[]; edges: LayoutEdgeInput[]; baseGapX: number; baseGapY: number }
  | { id: number; type: "alignNodes"; nodes: LayoutNodeInput[]; mode: string }
  | { id: number; type: "distributeNodes"; nodes: LayoutNodeInput[]; axis: string }
  | { id: number; type: "computeSnapGuides"; dragX: number; dragY: number; dragW: number; dragH: number; siblings: LayoutNodeInput[]; threshold: number }
  | { id: number; type: "processInk"; points: InkPoint[]; epsilon: number; subdivisions: number; baseWidth: number }
  | { id: number; type: "indexDocument"; doc: SearchDocument }
  | { id: number; type: "removeDocument"; idKey: string }
  | { id: number; type: "search"; query: string; limit: number }
  | { id: number; type: "recognizeShape"; points: InkPoint[] }
  | { id: number; type: "analyzeBoard"; nodes: LayoutNodeInput[]; edges: LayoutEdgeInput[]; tasks: TaskSummaryInput[] }
  | { id: number; type: "resolveOverlaps"; nodes: LayoutNodeInput[]; padding: number }
  | { id: number; type: "evaluateExpression"; expr: string }
  | { id: number; type: "topologicalSortBoard"; nodes: LayoutNodeInput[]; edges: LayoutEdgeInput[] }
  | { id: number; type: "applySpatialDiff"; batch: SpatialDiffBatch }
  | { id: number; type: "buildRenderBuffer"; minX: number; minY: number; maxX: number; maxY: number; zoom: number }
  | { id: number; type: "propagateDataFlow"; nodes: DataFlowNode[]; edges: LayoutEdgeInput[] }
  | { id: number; type: "computeGamificationState"; input: GamificationInput }
  | { id: number; type: "followPeerCamera"; peerX: number; peerY: number; viewportW: number; viewportH: number; zoom: number }
  | { id: number; type: "springStepCamera"; curr: CameraState; target: CameraState; vel: CameraState; dtS: number; stiffness: number; damping: number }
  | { id: number; type: "computeFitCamera"; bounds: WorldBounds; viewportW: number; viewportH: number; paddingPx: number }
  | { id: number; type: "zoomAtPoint"; cam: CameraState; screenX: number; screenY: number; factor: number }
  | {
      id: number;
      type: "solvePinchZoom";
      p1PrevX: number;
      p1PrevY: number;
      p2PrevX: number;
      p2PrevY: number;
      p1CurrX: number;
      p1CurrY: number;
      p2CurrX: number;
      p2CurrY: number;
      camX: number;
      camY: number;
      camZoom: number;
      minZoom: number;
      maxZoom: number;
    }
  | { id: number; type: "classifySwipe"; dx: number; dy: number; dtMs: number }
  | { id: number; type: "loadCueRules"; rules: CueEngineRuleInput[] }
  | { id: number; type: "matchTranscriptChunk"; text: string; nowMs: number }
  | { id: number; type: "tickCueClock"; elapsedSec: number; nowMs: number }
  | { id: number; type: "resetCueEngine" };

interface WasmCanvasCoreEngine {
  bulk_load(rects: SpatialRect[]): void;
  upsert_rect(id: string, x: number, y: number, width: number, height: number, z: number): void;
  remove_rect(id: string): boolean;
  viewport_cull(minX: number, minY: number, maxX: number, maxY: number): string[];
  hit_test_point(x: number, y: number): string | undefined;
  world_bounds(): WorldBounds | null;
  route_connector(fromId: string, toId: string, fromSide: string, toSide: string, stubMargin: number): unknown;
  route_edges_batch(edges: BatchEdgeRequest[]): unknown;
  auto_organize_dag(nodes: LayoutNodeInput[], edges: LayoutEdgeInput[], baseGapX: number, baseGapY: number): unknown;
  align_nodes(nodes: LayoutNodeInput[], mode: string): unknown;
  distribute_nodes(nodes: LayoutNodeInput[], axis: string): unknown;
  compute_snap_guides(dragX: number, dragY: number, dragW: number, dragH: number, siblings: LayoutNodeInput[], threshold: number): unknown;
  process_ink_stroke(points: InkPoint[], epsilon: number, subdivisions: number, baseWidth: number): unknown;
  index_document(doc: SearchDocument): void;
  remove_document(id: string): void;
  search_documents(query: string, queryEmbedding: number[] | null, limit: number): unknown;
  recognize_shape(points: InkPoint[]): unknown;
  analyze_board(nodes: LayoutNodeInput[], edges: LayoutEdgeInput[], tasks: TaskSummaryInput[]): unknown;
  resolve_overlaps(nodes: LayoutNodeInput[], padding: number): unknown;
  evaluate_expression(expr: string): unknown;
  topological_sort_board(nodes: LayoutNodeInput[], edges: LayoutEdgeInput[]): unknown;
  apply_spatial_diff(batch: SpatialDiffBatch): unknown;
  build_render_buffer(minX: number, minY: number, maxX: number, maxY: number, zoom: number): Float32Array;
  propagate_data_flow(nodes: DataFlowNode[], edges: LayoutEdgeInput[]): unknown;
  compute_gamification_state(input: GamificationInput): unknown;
  follow_peer_camera(peerX: number, peerY: number, viewportW: number, viewportH: number, zoom: number): unknown;
  spring_step_camera(curr: CameraState, target: CameraState, vel: CameraState, dtS: number, stiffness: number, damping: number): unknown;
  compute_fit_camera(bounds: WorldBounds, viewportW: number, viewportH: number, paddingPx: number): unknown;
  zoom_at_point(cam: CameraState, screenX: number, screenY: number, factor: number): unknown;
  solve_pinch_zoom(
    p1PrevX: number,
    p1PrevY: number,
    p2PrevX: number,
    p2PrevY: number,
    p1CurrX: number,
    p1CurrY: number,
    p2CurrX: number,
    p2CurrY: number,
    camX: number,
    camY: number,
    camZoom: number,
    minZoom: number,
    maxZoom: number
  ): unknown;
  classify_swipe(dx: number, dy: number, dtMs: number): unknown;
  load_cue_rules(rules: CueEngineRuleInput[]): number;
  match_transcript_chunk(text: string, nowMs: bigint): unknown;
  tick_cue_clock(elapsedSec: number, nowMs: bigint): unknown;
  reset_cue_engine(): void;
}

const BACKEND = "rust-wasm" as const;
let engine: WasmCanvasCoreEngine | null = null;
let initPromise: Promise<{ backend: "rust-wasm" }> | null = null;

async function initializeWasm(): Promise<{ backend: "rust-wasm" }> {
  if (engine) return { backend: BACKEND };
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const origin = typeof self !== "undefined" && self.location ? self.location.origin : "";
    const wasmModulePath = origin ? `${origin}/wasm/canvas_core.js` : "/wasm/canvas_core.js";
    const wasmMod = (await import(/* webpackIgnore: true */ wasmModulePath)) as {
      default?: () => Promise<unknown>;
      CanvasCoreEngine?: new () => WasmCanvasCoreEngine;
    };
    if (typeof wasmMod.default === "function") {
      await wasmMod.default();
    }
    if (typeof wasmMod.CanvasCoreEngine !== "function") {
      throw new Error("Rust/WASM engine failed to initialize: CanvasCoreEngine export missing");
    }
    engine = new wasmMod.CanvasCoreEngine();
    return { backend: BACKEND };
  })().catch((err: unknown) => {
    initPromise = null;
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Rust/WASM engine failed to initialize: ${message}`);
  });

  return initPromise;
}

function requireEngine(): WasmCanvasCoreEngine {
  if (!engine) {
    throw new Error("Rust/WASM engine is not initialized");
  }
  return engine;
}

/**
 * wasm-bindgen exposes Rust `u64` timestamps as JS `bigint`. Normalize safely before crossing the boundary.
 */
function toSafeUint64BigInt(nowMs: number): bigint {
  if (!Number.isFinite(nowMs) || nowMs < 0) return BigInt(0);
  return BigInt(Math.floor(nowMs));
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    if (req.type === "init") {
      const result = await initializeWasm();
      self.postMessage({ id: req.id, ok: true, result, backend: BACKEND });
      return;
    }

    const core = requireEngine();

    if (req.type === "buildRenderBuffer") {
      const raw = core.build_render_buffer(req.minX, req.minY, req.maxX, req.maxY, req.zoom);
      // Copy out of WASM linear memory before transferring so we never detach the WASM heap
      const owned = new Float32Array(raw.length);
      owned.set(raw);
      self.postMessage({ id: req.id, ok: true, result: owned, backend: BACKEND }, [owned.buffer]);
      return;
    }

    let result: unknown;
    switch (req.type) {
      case "bulkLoad":
        core.bulk_load(req.rects);
        result = true;
        break;
      case "upsertRect":
        core.upsert_rect(req.idKey, req.x, req.y, req.width, req.height, req.zIndex);
        result = true;
        break;
      case "removeRect":
        result = core.remove_rect(req.idKey);
        break;
      case "viewportCull":
        result = core.viewport_cull(req.minX, req.minY, req.maxX, req.maxY);
        break;
      case "hitTest":
        result = core.hit_test_point(req.x, req.y) ?? null;
        break;
      case "worldBounds":
        result = core.world_bounds();
        break;
      case "routeConnector":
        result = core.route_connector(
          req.fromId,
          req.toId,
          req.fromSide,
          req.toSide,
          req.stubMargin
        );
        break;
      case "routeEdgesBatch":
        result = core.route_edges_batch(req.edges);
        break;
      case "autoOrganizeDag":
        result = core.auto_organize_dag(req.nodes, req.edges, req.baseGapX, req.baseGapY);
        break;
      case "alignNodes":
        result = core.align_nodes(req.nodes, req.mode);
        break;
      case "distributeNodes":
        result = core.distribute_nodes(req.nodes, req.axis);
        break;
      case "computeSnapGuides":
        result = core.compute_snap_guides(
          req.dragX,
          req.dragY,
          req.dragW,
          req.dragH,
          req.siblings,
          req.threshold
        );
        break;
      case "processInk":
        result = core.process_ink_stroke(req.points, req.epsilon, req.subdivisions, req.baseWidth);
        break;
      case "indexDocument":
        core.index_document(req.doc);
        result = true;
        break;
      case "removeDocument":
        core.remove_document(req.idKey);
        result = true;
        break;
      case "search":
        result = core.search_documents(req.query, null, req.limit);
        break;
      case "recognizeShape":
        result = core.recognize_shape(req.points);
        break;
      case "analyzeBoard":
        result = core.analyze_board(req.nodes, req.edges, req.tasks);
        break;
      case "resolveOverlaps":
        result = core.resolve_overlaps(req.nodes, req.padding);
        break;
      case "evaluateExpression":
        result = core.evaluate_expression(req.expr);
        break;
      case "topologicalSortBoard":
        result = core.topological_sort_board(req.nodes, req.edges);
        break;
      case "applySpatialDiff":
        result = core.apply_spatial_diff(req.batch);
        break;
      case "propagateDataFlow":
        result = core.propagate_data_flow(req.nodes, req.edges);
        break;
      case "computeGamificationState":
        result = core.compute_gamification_state(req.input);
        break;
      case "followPeerCamera":
        result = core.follow_peer_camera(
          req.peerX,
          req.peerY,
          req.viewportW,
          req.viewportH,
          req.zoom
        );
        break;
      case "springStepCamera":
        result = core.spring_step_camera(
          req.curr,
          req.target,
          req.vel,
          req.dtS,
          req.stiffness,
          req.damping
        );
        break;
      case "computeFitCamera":
        result = core.compute_fit_camera(
          req.bounds,
          req.viewportW,
          req.viewportH,
          req.paddingPx
        );
        break;
      case "zoomAtPoint":
        result = core.zoom_at_point(req.cam, req.screenX, req.screenY, req.factor);
        break;
      case "solvePinchZoom":
        result = core.solve_pinch_zoom(
          req.p1PrevX,
          req.p1PrevY,
          req.p2PrevX,
          req.p2PrevY,
          req.p1CurrX,
          req.p1CurrY,
          req.p2CurrX,
          req.p2CurrY,
          req.camX,
          req.camY,
          req.camZoom,
          req.minZoom,
          req.maxZoom
        );
        break;
      case "classifySwipe":
        result = core.classify_swipe(req.dx, req.dy, req.dtMs);
        break;
      case "loadCueRules":
        result = core.load_cue_rules(req.rules);
        break;
      case "matchTranscriptChunk":
        result = core.match_transcript_chunk(req.text, toSafeUint64BigInt(req.nowMs));
        break;
      case "tickCueClock":
        result = core.tick_cue_clock(Math.max(0, Math.floor(req.elapsedSec)), toSafeUint64BigInt(req.nowMs));
        break;
      case "resetCueEngine":
        core.reset_cue_engine();
        result = true;
        break;
    }

    self.postMessage({ id: req.id, ok: true, result, backend: BACKEND });
  } catch (err) {
    self.postMessage({
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
