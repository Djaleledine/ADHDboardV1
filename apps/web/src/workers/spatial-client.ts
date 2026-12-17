import type {
  BoardAnalytics,
  BoardTopoResult,
  ExprEvalResult,
  RecognizedShape,
  DataFlowNode,
  DataFlowUpdate,
  SpatialDiffBatch,
  SpatialDiffSummary,
  TaskSummaryInput,
} from "../canvas/rust-parity";
import type {
  BatchEdgeRequest,
  BatchEdgeResult,
  InkPoint,
  InkProcessResult,
  LayoutEdgeInput,
  LayoutNodeInput,
  LayoutPosition,
  RoutedConnector,
  SearchDocument,
  SearchHit,
  SpatialRect,
} from "./fallback-engine";
import { FallbackSpatialEngine } from "./fallback-engine";

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

/**
 * Typed RPC client communicating with `spatial.worker.ts` (Rust/WASM + TS fallback) off the 60 FPS UI thread.
 */
export class SpatialWorkerClient {
  private worker: Worker | null = null;
  private localFallback: FallbackSpatialEngine | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingCall>();
  public backend: "rust-wasm" | "ts-fallback" = "ts-fallback";

  constructor() {
    if (typeof window !== "undefined" && typeof Worker !== "undefined") {
      try {
        this.worker = new Worker(new URL("./spatial.worker.ts", import.meta.url), {
          type: "module",
        });
        this.worker.onmessage = (event: MessageEvent) => {
          const { id, ok, result, error, backend } = event.data as {
            id: number;
            ok: boolean;
            result: unknown;
            error?: string;
            backend?: "rust-wasm" | "ts-fallback";
          };
          if (backend) this.backend = backend;
          const call = this.pending.get(id);
          if (!call) return;
          this.pending.delete(id);
          if (ok) call.resolve(result);
          else call.reject(new Error(error ?? "Spatial worker error"));
        };
      } catch {
        this.localFallback = new FallbackSpatialEngine();
      }
    } else {
      this.localFallback = new FallbackSpatialEngine();
    }
  }

  private rpc<T>(payload: Record<string, unknown>): Promise<T> {
    if (!this.worker) {
      return Promise.reject(new Error("Worker unavailable"));
    }
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.worker!.postMessage({ id, ...payload });
    });
  }

  public async init(): Promise<"rust-wasm" | "ts-fallback"> {
    if (this.localFallback) return "ts-fallback";
    const res = await this.rpc<{ backend: "rust-wasm" | "ts-fallback" }>({ type: "init" });
    this.backend = res.backend;
    return res.backend;
  }

  public async bulkLoad(rects: SpatialRect[]): Promise<void> {
    if (this.localFallback) {
      this.localFallback.bulk_load(rects);
      return;
    }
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
    if (this.localFallback) {
      this.localFallback.upsert_rect(idKey, x, y, width, height, zIndex);
      return;
    }
    await this.rpc({ type: "upsertRect", idKey, x, y, width, height, zIndex });
  }

  public async removeRect(idKey: string): Promise<boolean> {
    if (this.localFallback) return this.localFallback.remove_rect(idKey);
    return this.rpc<boolean>({ type: "removeRect", idKey });
  }

  public async viewportCull(minX: number, minY: number, maxX: number, maxY: number): Promise<string[]> {
    if (this.localFallback) return this.localFallback.viewport_cull(minX, minY, maxX, maxY);
    return this.rpc<string[]>({ type: "viewportCull", minX, minY, maxX, maxY });
  }

  public async hitTest(x: number, y: number): Promise<string | null> {
    if (this.localFallback) return this.localFallback.hit_test_point(x, y) ?? null;
    return this.rpc<string | null>({ type: "hitTest", x, y });
  }

  public async worldBounds(): Promise<{ min_x: number; min_y: number; max_x: number; max_y: number } | null> {
    if (this.localFallback) return this.localFallback.world_bounds();
    return this.rpc({ type: "worldBounds" });
  }

  public async routeConnector(
    fromId: string,
    toId: string,
    fromSide: string,
    toSide: string,
    stubMargin = 24
  ): Promise<RoutedConnector | null> {
    if (this.localFallback) {
      return this.localFallback.route_connector(fromId, toId, fromSide, toSide, stubMargin);
    }
    return this.rpc<RoutedConnector | null>({
      type: "routeConnector",
      fromId,
      toId,
      fromSide,
      toSide,
      stubMargin,
    });
  }

  /** Routes all orthogonal edges in a single Worker/Rust-WASM batch call for 60 FPS performance. */
  public async routeEdgesBatch(edges: BatchEdgeRequest[]): Promise<BatchEdgeResult[]> {
    if (edges.length === 0) return [];
    if (this.localFallback) {
      return this.localFallback.route_edges_batch(edges);
    }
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
    if (this.localFallback) {
      return this.localFallback.auto_organize_dag(nodes, edges, baseGapX, baseGapY);
    }
    return this.rpc<LayoutPosition[]>({
      type: "autoOrganizeDag",
      nodes,
      edges,
      baseGapX,
      baseGapY,
    });
  }

  public async processInk(
    points: InkPoint[],
    epsilon = 1.4,
    subdivisions = 4,
    baseWidth = 5
  ): Promise<InkProcessResult> {
    if (this.localFallback) {
      return this.localFallback.process_ink_stroke(points, epsilon, subdivisions, baseWidth);
    }
    return this.rpc<InkProcessResult>({
      type: "processInk",
      points,
      epsilon,
      subdivisions,
      baseWidth,
    });
  }

  public async indexDocument(doc: SearchDocument): Promise<void> {
    if (this.localFallback) {
      this.localFallback.index_document(doc);
      return;
    }
    await this.rpc({ type: "indexDocument", doc });
  }

  public async removeDocument(idKey: string): Promise<void> {
    if (this.localFallback) {
      this.localFallback.remove_document(idKey);
      return;
    }
    await this.rpc({ type: "removeDocument", idKey });
  }

  public async search(query: string, limit = 12): Promise<SearchHit[]> {
    if (this.localFallback) return this.localFallback.search_documents(query, null, limit);
    return this.rpc<SearchHit[]>({ type: "search", query, limit });
  }

  /** Pure-Rust geometric stroke recognizer (circle, rectangle, triangle, line, freehand). */
  public async recognizeShape(points: InkPoint[]): Promise<RecognizedShape> {
    if (this.localFallback) return this.localFallback.recognize_shape(points);
    return this.rpc<RecognizedShape>({ type: "recognizeShape", points });
  }

  /** Pure-Rust board analytics: connected clusters, overlaps, degree, and task health. */
  public async analyzeBoard(
    nodes: LayoutNodeInput[],
    edges: LayoutEdgeInput[],
    tasks: TaskSummaryInput[]
  ): Promise<BoardAnalytics> {
    if (this.localFallback) return this.localFallback.analyze_board(nodes, edges, tasks);
    return this.rpc<BoardAnalytics>({ type: "analyzeBoard", nodes, edges, tasks });
  }

  /** Pure-Rust iterative AABB overlap/collision resolver. */
  public async resolveOverlaps(nodes: LayoutNodeInput[], padding = 24): Promise<LayoutPosition[]> {
    if (nodes.length <= 1) return nodes.map((n) => ({ id: n.id, x: n.x, y: n.y }));
    if (this.localFallback) return this.localFallback.resolve_overlaps(nodes, padding);
    return this.rpc<LayoutPosition[]>({ type: "resolveOverlaps", nodes, padding });
  }

  /** Pure-Rust sandboxed math expression evaluator. */
  public async evaluateExpression(expr: string): Promise<ExprEvalResult> {
    if (this.localFallback) return this.localFallback.evaluate_expression(expr);
    return this.rpc<ExprEvalResult>({ type: "evaluateExpression", expr });
  }

  /** Pure-Rust topological sort & cycle detector for the canvas graph. */
  public async topologicalSortBoard(
    nodes: LayoutNodeInput[],
    edges: LayoutEdgeInput[]
  ): Promise<BoardTopoResult> {
    if (this.localFallback) return this.localFallback.topological_sort_board(nodes, edges);
    return this.rpc<BoardTopoResult>({ type: "topologicalSortBoard", nodes, edges });
  }

  /** Incremental R-Tree diffing in Rust/WASM. */
  public async applySpatialDiff(batch: SpatialDiffBatch): Promise<SpatialDiffSummary> {
    if (this.localFallback) return this.localFallback.apply_spatial_diff(batch);
    return this.rpc<SpatialDiffSummary>({ type: "applySpatialDiff", batch });
  }

  /** Flat Float32Array render command buffer built directly in Rust/WASM. */
  public async buildRenderBuffer(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    zoom: number
  ): Promise<Float32Array> {
    if (this.localFallback) return this.localFallback.build_render_buffer(minX, minY, maxX, maxY, zoom);
    return this.rpc<Float32Array>({ type: "buildRenderBuffer", minX, minY, maxX, maxY, zoom });
  }

  /** Live node-to-node numeric data-flow propagation in Rust/WASM. */
  public async propagateDataFlow(
    nodes: DataFlowNode[],
    edges: LayoutEdgeInput[]
  ): Promise<DataFlowUpdate[]> {
    if (this.localFallback) return this.localFallback.propagate_data_flow(nodes, edges);
    return this.rpc<DataFlowUpdate[]>({ type: "propagateDataFlow", nodes, edges });
  }

  public destroy(): void {
    this.worker?.terminate();
    this.worker = null;
    this.pending.clear();
  }
}
