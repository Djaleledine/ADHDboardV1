/// <reference lib="webworker" />
import type { DataFlowNode, SpatialDiffBatch, TaskSummaryInput } from "../canvas/rust-parity";
import {
  FallbackSpatialEngine,
  type BatchEdgeRequest,
  type InkPoint,
  type LayoutEdgeInput,
  type LayoutNodeInput,
  type SearchDocument,
  type SpatialRect,
} from "./fallback-engine";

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
  | { id: number; type: "propagateDataFlow"; nodes: DataFlowNode[]; edges: LayoutEdgeInput[] };

interface EngineLike {
  bulk_load(rects: SpatialRect[]): void;
  upsert_rect(id: string, x: number, y: number, width: number, height: number, z: number): void;
  remove_rect(id: string): boolean;
  viewport_cull(minX: number, minY: number, maxX: number, maxY: number): string[];
  hit_test_point(x: number, y: number): string | undefined;
  world_bounds(): { min_x: number; min_y: number; max_x: number; max_y: number } | null;
  route_connector(fromId: string, toId: string, fromSide: string, toSide: string, stubMargin: number): unknown;
  route_edges_batch?(edges: BatchEdgeRequest[]): unknown;
  auto_organize_dag?(nodes: LayoutNodeInput[], edges: LayoutEdgeInput[], baseGapX: number, baseGapY: number): unknown;
  process_ink_stroke(points: InkPoint[], epsilon: number, subdivisions: number, baseWidth: number): unknown;
  index_document(doc: SearchDocument): void;
  remove_document(id: string): void;
  search_documents(query: string, queryEmbedding: number[] | null, limit: number): unknown;
  recognize_shape?(points: InkPoint[]): unknown;
  analyze_board?(nodes: LayoutNodeInput[], edges: LayoutEdgeInput[], tasks: TaskSummaryInput[]): unknown;
  resolve_overlaps?(nodes: LayoutNodeInput[], padding: number): unknown;
  evaluate_expression?(expr: string): unknown;
  topological_sort_board?(nodes: LayoutNodeInput[], edges: LayoutEdgeInput[]): unknown;
  apply_spatial_diff?(batch: SpatialDiffBatch): unknown;
  build_render_buffer?(minX: number, minY: number, maxX: number, maxY: number, zoom: number): Float32Array;
  propagate_data_flow?(nodes: DataFlowNode[], edges: LayoutEdgeInput[]): unknown;
}

const fallback = new FallbackSpatialEngine();
let engine: EngineLike = fallback;
let backend: "rust-wasm" | "ts-fallback" = "ts-fallback";

async function initializeEngine(): Promise<{ backend: "rust-wasm" | "ts-fallback" }> {
  try {
    // Load compiled Rust/WASM module from `pnpm build:wasm` when present
    const origin = typeof self !== "undefined" && self.location ? self.location.origin : "";
    const wasmModulePath = origin ? `${origin}/wasm/canvas_core.js` : "/wasm/canvas_core.js";
    const wasmMod = await import(/* webpackIgnore: true */ wasmModulePath);
    if (typeof wasmMod.default === "function") {
      await wasmMod.default();
    }
    if (typeof wasmMod.CanvasCoreEngine === "function") {
      engine = new wasmMod.CanvasCoreEngine() as EngineLike;
      backend = "rust-wasm";
      return { backend };
    }
  } catch {
    // Gracefully stay on the pure-TS algorithmic fallback if WASM is not yet built
  }
  backend = "ts-fallback";
  return { backend };
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    let result: unknown;
    switch (req.type) {
      case "init":
        result = await initializeEngine();
        break;
      case "bulkLoad":
        engine.bulk_load(req.rects);
        result = true;
        break;
      case "upsertRect":
        engine.upsert_rect(req.idKey, req.x, req.y, req.width, req.height, req.zIndex);
        result = true;
        break;
      case "removeRect":
        result = engine.remove_rect(req.idKey);
        break;
      case "viewportCull":
        result = engine.viewport_cull(req.minX, req.minY, req.maxX, req.maxY);
        break;
      case "hitTest":
        result = engine.hit_test_point(req.x, req.y) ?? null;
        break;
      case "worldBounds":
        result = engine.world_bounds();
        break;
      case "routeConnector":
        result = engine.route_connector(req.fromId, req.toId, req.fromSide, req.toSide, req.stubMargin);
        break;
      case "routeEdgesBatch":
        if (typeof engine.route_edges_batch === "function") {
          result = engine.route_edges_batch(req.edges);
        } else {
          result = req.edges
            .map((e) => {
              const routed = engine.route_connector(e.from_id, e.to_id, e.from_side, e.to_side, e.stub_margin);
              return routed ? { id: e.id, routed } : null;
            })
            .filter(Boolean);
        }
        break;
      case "autoOrganizeDag":
        if (typeof engine.auto_organize_dag === "function") {
          result = engine.auto_organize_dag(req.nodes, req.edges, req.baseGapX, req.baseGapY);
        } else {
          result = fallback.auto_organize_dag(req.nodes, req.edges, req.baseGapX, req.baseGapY);
        }
        break;
      case "processInk":
        result = engine.process_ink_stroke(req.points, req.epsilon, req.subdivisions, req.baseWidth);
        break;
      case "indexDocument":
        engine.index_document(req.doc);
        result = true;
        break;
      case "removeDocument":
        engine.remove_document(req.idKey);
        result = true;
        break;
      case "search":
        result = engine.search_documents(req.query, null, req.limit);
        break;
      case "recognizeShape":
        result = typeof engine.recognize_shape === "function"
          ? engine.recognize_shape(req.points)
          : fallback.recognize_shape(req.points);
        break;
      case "analyzeBoard":
        result = typeof engine.analyze_board === "function"
          ? engine.analyze_board(req.nodes, req.edges, req.tasks)
          : fallback.analyze_board(req.nodes, req.edges, req.tasks);
        break;
      case "resolveOverlaps":
        result = typeof engine.resolve_overlaps === "function"
          ? engine.resolve_overlaps(req.nodes, req.padding)
          : fallback.resolve_overlaps(req.nodes, req.padding);
        break;
      case "evaluateExpression":
        result = typeof engine.evaluate_expression === "function"
          ? engine.evaluate_expression(req.expr)
          : fallback.evaluate_expression(req.expr);
        break;
      case "topologicalSortBoard":
        result = typeof engine.topological_sort_board === "function"
          ? engine.topological_sort_board(req.nodes, req.edges)
          : fallback.topological_sort_board(req.nodes, req.edges);
        break;
      case "applySpatialDiff":
        result = typeof engine.apply_spatial_diff === "function"
          ? engine.apply_spatial_diff(req.batch)
          : fallback.apply_spatial_diff(req.batch);
        break;
      case "buildRenderBuffer":
        result = typeof engine.build_render_buffer === "function"
          ? engine.build_render_buffer(req.minX, req.minY, req.maxX, req.maxY, req.zoom)
          : fallback.build_render_buffer(req.minX, req.minY, req.maxX, req.maxY, req.zoom);
        break;
      case "propagateDataFlow":
        result = typeof engine.propagate_data_flow === "function"
          ? engine.propagate_data_flow(req.nodes, req.edges)
          : fallback.propagate_data_flow(req.nodes, req.edges);
        break;
    }
    self.postMessage({ id: req.id, ok: true, result, backend });
  } catch (err) {
    self.postMessage({ id: req.id, ok: false, error: (err as Error).message });
  }
};
