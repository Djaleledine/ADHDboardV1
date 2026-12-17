import {
  analyzeBoardLocal,
  classifySwipeLocal,
  evaluateExpressionLocal,
  recognizeShapeLocal,
  resolveOverlapsLocal,
  propagateDataFlowLocal,
  topologicalSortBoardLocal,
  type DataFlowNode,
  type DataFlowUpdate,
  type SpatialDiffBatch,
  type SpatialDiffSummary,
  type BoardAnalytics,
  type BoardTopoResult,
  type ExprEvalResult,
  type RecognizedShape,
  type SwipeGesture,
  type TaskSummaryInput,
} from "../canvas/rust-parity";
export interface SpatialRect {
  id: string;
  min_x: number;
  min_y: number;
  max_x: number;
  max_y: number;
  z_index: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface InkPoint {
  x: number;
  y: number;
  pressure: number;
}

export interface RoutedConnector {
  points: Point2D[];
  end_angle: number;
  label_position: Point2D;
}

export interface SearchDocument {
  id: string;
  title: string;
  body: string;
  tags: string[];
  embedding?: number[] | null;
}

export interface SearchHit {
  id: string;
  score: number;
  bm25_score: number;
  vector_score: number;
  snippet: string;
}

export interface InkProcessResult {
  simplified: InkPoint[];
  smoothed: InkPoint[];
  outline: Point2D[];
}
export interface LayoutNodeInput {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutEdgeInput {
  from_id: string;
  to_id: string;
  label: string;
}

export interface LayoutPosition {
  id: string;
  x: number;
  y: number;
}

export interface BatchEdgeRequest {
  id: string;
  from_id: string;
  to_id: string;
  from_side: string;
  to_side: string;
  stub_margin: number;
}

export interface BatchEdgeResult {
  id: string;
  routed: RoutedConnector;
}


const CELL_SIZE = 512;
const VECTOR_DIM = 128;
const STOPWORDS = new Set([
  "the", "and", "for", "that", "with", "this", "from", "are", "was", "were",
  "have", "has", "had", "not", "but", "you", "your", "into", "about",
]);

function normalizeToken(token: string): string {
  let s = token.toLowerCase();
  if (s.length > 4) {
    for (const suffix of ["ing", "ed", "es", "s"]) {
      if (s.endsWith(suffix) && s.length > suffix.length + 2) {
        s = s.slice(0, -suffix.length);
        break;
      }
    }
  }
  return s;
}

function tokenize(text: string): string[] {
  return text
    .split(/[^a-zA-Z0-9]+/)
    .filter((t) => t.length >= 2)
    .map(normalizeToken)
    .filter((t) => !STOPWORDS.has(t));
}

function computeLocalVector(text: string): Float32Array {
  const vec = new Float32Array(VECTOR_DIM);
  const clean = text.toLowerCase().replace(/[^a-z0-9]+/g, " ");
  if (clean.length < 3) return vec;
  for (let i = 0; i <= clean.length - 3; i++) {
    let h = 2166136261 >>> 0;
    for (let j = 0; j < 3; j++) {
      h ^= clean.charCodeAt(i + j);
      h = Math.imul(h, 16777619) >>> 0;
    }
    const idx = h % VECTOR_DIM;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] = (vec[idx] ?? 0) + sign;
  }
  let normSq = 0;
  for (let i = 0; i < VECTOR_DIM; i++) {
    const v = vec[i] ?? 0;
    normSq += v * v;
  }
  const norm = Math.sqrt(normSq);
  if (norm > 1e-6) {
    for (let i = 0; i < VECTOR_DIM; i++) {
      vec[i] = (vec[i] ?? 0) / norm;
    }
  }
  return vec;
}

function cosineSim(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  const denom = Math.max(Math.sqrt(na) * Math.sqrt(nb), 1e-9);
  return Math.max(-1, Math.min(1, dot / denom));
}

/**
 * Pure TypeScript spatial, ink, connector-routing, and hybrid BM25+vector engine.
 * Used as an automatic runtime fallback inside the Web Worker if the Rust/WASM
 * bundle (`apps/web/src/wasm/canvas_core.js`) has not been compiled yet.
 */
export class FallbackSpatialEngine {
  private byId = new Map<string, SpatialRect>();
  private grid = new Map<string, Set<string>>();

  private docs = new Map<
    string,
    { id: string; title: string; body: string; tf: Map<string, number>; len: number; vec: Float32Array }
  >();
  private df = new Map<string, number>();
  private totalDocLen = 0;

  public node_count(): number {
    return this.byId.size;
  }

  public clear(): void {
    this.byId.clear();
    this.grid.clear();
    this.docs.clear();
    this.df.clear();
    this.totalDocLen = 0;
  }

  private cellsFor(r: SpatialRect): string[] {
    const x0 = Math.floor(r.min_x / CELL_SIZE);
    const x1 = Math.floor(r.max_x / CELL_SIZE);
    const y0 = Math.floor(r.min_y / CELL_SIZE);
    const y1 = Math.floor(r.max_y / CELL_SIZE);
    const keys: string[] = [];
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        keys.push(`${cx}:${cy}`);
      }
    }
    return keys;
  }

  public bulk_load(rects: SpatialRect[]): void {
    this.byId.clear();
    this.grid.clear();
    for (const r of rects) {
      this.upsert_rect(r.id, r.min_x, r.min_y, r.max_x - r.min_x, r.max_y - r.min_y, r.z_index);
    }
  }

  public upsert_rect(
    id: string,
    x: number,
    y: number,
    width: number,
    height: number,
    z_index: number
  ): void {
    const prev = this.byId.get(id);
    if (prev) {
      for (const key of this.cellsFor(prev)) {
        this.grid.get(key)?.delete(id);
      }
    }
    const rect: SpatialRect = {
      id,
      min_x: Math.min(x, x + width),
      min_y: Math.min(y, y + height),
      max_x: Math.max(x, x + width),
      max_y: Math.max(y, y + height),
      z_index,
    };
    this.byId.set(id, rect);
    for (const key of this.cellsFor(rect)) {
      let bucket = this.grid.get(key);
      if (!bucket) {
        bucket = new Set();
        this.grid.set(key, bucket);
      }
      bucket.add(id);
    }
  }

  public remove_rect(id: string): boolean {
    this.remove_document(id);
    const prev = this.byId.get(id);
    if (!prev) return false;
    for (const key of this.cellsFor(prev)) {
      this.grid.get(key)?.delete(id);
    }
    this.byId.delete(id);
    return true;
  }

  public viewport_cull(minX: number, minY: number, maxX: number, maxY: number): string[] {
    const loX = Math.min(minX, maxX);
    const hiX = Math.max(minX, maxX);
    const loY = Math.min(minY, maxY);
    const hiY = Math.max(minY, maxY);
    const x0 = Math.floor(loX / CELL_SIZE);
    const x1 = Math.floor(hiX / CELL_SIZE);
    const y0 = Math.floor(loY / CELL_SIZE);
    const y1 = Math.floor(hiY / CELL_SIZE);

    const seen = new Set<string>();
    const matches: SpatialRect[] = [];

    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const bucket = this.grid.get(`${cx}:${cy}`);
        if (!bucket) continue;
        for (const id of bucket) {
          if (seen.has(id)) continue;
          seen.add(id);
          const r = this.byId.get(id);
          if (r && r.max_x >= loX && r.min_x <= hiX && r.max_y >= loY && r.min_y <= hiY) {
            matches.push(r);
          }
        }
      }
    }

    matches.sort((a, b) => a.z_index - b.z_index || a.id.localeCompare(b.id));
    return matches.map((m) => m.id);
  }

  public hit_test_point(px: number, py: number): string | undefined {
    const cx = Math.floor(px / CELL_SIZE);
    const cy = Math.floor(py / CELL_SIZE);
    const bucket = this.grid.get(`${cx}:${cy}`);
    if (!bucket) return undefined;

    let best: SpatialRect | null = null;
    for (const id of bucket) {
      const r = this.byId.get(id);
      if (r && px >= r.min_x && px <= r.max_x && py >= r.min_y && py <= r.max_y) {
        if (!best || r.z_index > best.z_index || (r.z_index === best.z_index && r.id > best.id)) {
          best = r;
        }
      }
    }
    return best?.id;
  }

  public world_bounds(): { min_x: number; min_y: number; max_x: number; max_y: number } | null {
    if (this.byId.size === 0) return null;
    let min_x = Infinity;
    let min_y = Infinity;
    let max_x = -Infinity;
    let max_y = -Infinity;
    for (const r of this.byId.values()) {
      if (r.min_x < min_x) min_x = r.min_x;
      if (r.min_y < min_y) min_y = r.min_y;
      if (r.max_x > max_x) max_x = r.max_x;
      if (r.max_y > max_y) max_y = r.max_y;
    }
    return { min_x, min_y, max_x, max_y };
  }

  public route_connector(
    fromId: string,
    toId: string,
    fromSide: string,
    toSide: string,
    stubMargin = 24
  ): RoutedConnector | null {
    const from = this.byId.get(fromId);
    const to = this.byId.get(toId);
    if (!from || !to) return null;

    const fcx = (from.min_x + from.max_x) * 0.5;
    const fcy = (from.min_y + from.max_y) * 0.5;
    const tcx = (to.min_x + to.max_x) * 0.5;
    const tcy = (to.min_y + to.max_y) * 0.5;
    const dx = tcx - fcx;
    const dy = tcy - fcy;

    const autoFrom = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? "right" : "left") : dy >= 0 ? "bottom" : "top";
    const autoTo = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? "left" : "right") : dy >= 0 ? "top" : "bottom";
    const fs = fromSide === "auto" ? autoFrom : fromSide;
    const ts = toSide === "auto" ? autoTo : toSide;

    const anchor = (r: SpatialRect, side: string): [Point2D, Point2D] => {
      const cx = (r.min_x + r.max_x) * 0.5;
      const cy = (r.min_y + r.max_y) * 0.5;
      switch (side) {
        case "top":
          return [{ x: cx, y: r.min_y }, { x: 0, y: -1 }];
        case "right":
          return [{ x: r.max_x, y: cy }, { x: 1, y: 0 }];
        case "bottom":
          return [{ x: cx, y: r.max_y }, { x: 0, y: 1 }];
        case "left":
          return [{ x: r.min_x, y: cy }, { x: -1, y: 0 }];
        default:
          return [{ x: cx, y: cy }, { x: 1, y: 0 }];
      }
    };

    const [start, sDir] = anchor(from, fs);
    const [end, eDir] = anchor(to, ts);
    const m = Math.max(16, stubMargin);
    const s1 = { x: start.x + sDir.x * m, y: start.y + sDir.y * m };
    const e1 = { x: end.x + eDir.x * m, y: end.y + eDir.y * m };

    const pts: Point2D[] = [start, s1];
    const hStart = Math.abs(sDir.x) > 0.5;
    const hEnd = Math.abs(eDir.x) > 0.5;

    if (hStart && hEnd) {
      const midX = (s1.x + e1.x) * 0.5;
      pts.push({ x: midX, y: s1.y }, { x: midX, y: e1.y });
    } else if (!hStart && !hEnd) {
      const midY = (s1.y + e1.y) * 0.5;
      pts.push({ x: s1.x, y: midY }, { x: e1.x, y: midY });
    } else if (hStart) {
      pts.push({ x: e1.x, y: s1.y });
    } else {
      pts.push({ x: s1.x, y: e1.y });
    }
    pts.push(e1, end);

    const last = pts[pts.length - 1]!;
    const prev = pts[pts.length - 2]!;
    const end_angle = Math.atan2(last.y - prev.y, last.x - prev.x);
    const midIdx = Math.floor(pts.length / 2);
    const label_position = pts[midIdx] ?? { x: (start.x + end.x) * 0.5, y: (start.y + end.y) * 0.5 };

    return { points: pts, end_angle, label_position };
  }

  public process_ink_stroke(
    points: InkPoint[],
    epsilon: number,
    subdivisions: number,
    baseWidth: number
  ): InkProcessResult {
    const simplified = simplifyDP(points, epsilon);
    const smoothed = smoothCatmullRom(simplified, subdivisions);
    const outline = buildStrokeOutline(smoothed, baseWidth);
    return { simplified, smoothed, outline };
  }

  public remove_document(id: string): void {
    const old = this.docs.get(id);
    if (!old) return;
    this.totalDocLen -= old.len;
    for (const term of old.tf.keys()) {
      const cur = (this.df.get(term) ?? 1) - 1;
      if (cur <= 0) this.df.delete(term);
      else this.df.set(term, cur);
    }
    this.docs.delete(id);
  }

  public index_document(doc: SearchDocument): void {
    this.remove_document(doc.id);
    const tf = new Map<string, number>();
    for (const t of tokenize(doc.title)) tf.set(t, (tf.get(t) ?? 0) + 2.5);
    for (const tag of doc.tags) {
      for (const t of tokenize(tag)) tf.set(t, (tf.get(t) ?? 0) + 2.0);
    }
    for (const t of tokenize(doc.body)) tf.set(t, (tf.get(t) ?? 0) + 1.0);

    let len = 0;
    for (const v of tf.values()) len += v;
    len = Math.max(1, len);
    for (const term of tf.keys()) this.df.set(term, (this.df.get(term) ?? 0) + 1);
    this.totalDocLen += len;

    const vec = doc.embedding?.length
      ? Float32Array.from(doc.embedding)
      : computeLocalVector(`${doc.title} ${doc.tags.join(" ")} ${doc.body}`);

    this.docs.set(doc.id, { id: doc.id, title: doc.title, body: doc.body, tf, len, vec });
  }

  public search_documents(query: string, queryEmbedding: number[] | null, limit: number): SearchHit[] {
    if (this.docs.size === 0 || !query.trim()) return [];
    const qTerms = Array.from(new Set(tokenize(query)));
    const nDocs = this.docs.size;
    const avgDl = Math.max(1, this.totalDocLen / nDocs);
    const k1 = 1.5;
    const b = 0.75;
    const qVec = queryEmbedding?.length ? Float32Array.from(queryEmbedding) : computeLocalVector(query);

    const scored: { id: string; bm25: number; vec: number }[] = [];
    for (const doc of this.docs.values()) {
      let bm25 = 0;
      for (const term of qTerms) {
        const tf = doc.tf.get(term);
        if (!tf) continue;
        const df = this.df.get(term) ?? 0;
        const idf = Math.log((nDocs - df + 0.5) / (df + 0.5) + 1);
        bm25 += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (doc.len / avgDl))));
      }
      const vec = doc.vec.length === qVec.length ? Math.max(0, cosineSim(doc.vec, qVec)) : 0;
      if (bm25 > 0 || vec > 0.12) {
        scored.push({ id: doc.id, bm25, vec });
      }
    }

    const byBm25 = [...scored].sort((a, b) => b.bm25 - a.bm25);
    const byVec = [...scored].sort((a, b) => b.vec - a.vec);
    const rrf = new Map<string, { score: number; bm25: number; vec: number }>();

    byBm25.forEach((item, idx) => {
      const cur = rrf.get(item.id) ?? { score: 0, bm25: item.bm25, vec: item.vec };
      if (item.bm25 > 0) cur.score += 1.2 / (60 + idx + 1);
      rrf.set(item.id, cur);
    });
    byVec.forEach((item, idx) => {
      const cur = rrf.get(item.id) ?? { score: 0, bm25: item.bm25, vec: item.vec };
      if (item.vec > 0.12) cur.score += 1.0 / (60 + idx + 1);
      rrf.set(item.id, cur);
    });

    return Array.from(rrf.entries())
      .map(([id, s]) => {
        const doc = this.docs.get(id)!;
        const text = (doc.body || doc.title).replace(/\s+/g, " ").trim();
        return {
          id,
          score: s.score,
          bm25_score: s.bm25,
          vector_score: s.vec,
          snippet: text.slice(0, 120),
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.max(1, limit));
  }

  public route_edges_batch(reqs: BatchEdgeRequest[]): BatchEdgeResult[] {
    const out: BatchEdgeResult[] = [];
    for (const r of reqs) {
      const routed = this.route_connector(r.from_id, r.to_id, r.from_side, r.to_side, r.stub_margin);
      if (routed) out.push({ id: r.id, routed });
    }
    return out;
  }

  public auto_organize_dag(
    nodes: LayoutNodeInput[],
    edges: LayoutEdgeInput[],
    baseGapX = 96,
    baseGapY = 36
  ): LayoutPosition[] {
    if (nodes.length === 0) return [];
    const idToIdx = new Map<string, number>(nodes.map((n, i) => [n.id, i]));
    const n = nodes.length;
    const adj: { to: number; clearance: number }[][] = Array.from({ length: n }, () => []);
    const rev: number[][] = Array.from({ length: n }, () => []);
    const undir: number[][] = Array.from({ length: n }, () => []);

    for (const e of edges) {
      const u = idToIdx.get(e.from_id);
      const v = idToIdx.get(e.to_id);
      if (u === undefined || v === undefined || u === v) continue;
      const trimmed = (e.label ?? "").trim();
      const clearance = trimmed ? Math.max(baseGapX, trimmed.length * 8.4 + 68) : baseGapX;
      adj[u]!.push({ to: v, clearance });
      rev[v]!.push(u);
      undir[u]!.push(v);
      undir[v]!.push(u);
    }

    const originX = Math.min(...nodes.map((nd) => nd.x));
    const originY = Math.min(...nodes.map((nd) => nd.y));

    const order = Array.from({ length: n }, (_, i) => i).sort(
      (a, b) => nodes[a]!.y - nodes[b]!.y || nodes[a]!.x - nodes[b]!.x
    );
    const visited = new Uint8Array(n);
    const comps: number[][] = [];
    const isolated: number[] = [];

    for (const idx of order) {
      if (visited[idx]) continue;
      if (undir[idx]!.length === 0) {
        visited[idx] = 1;
        isolated.push(idx);
        continue;
      }
      const comp: number[] = [];
      const q: number[] = [idx];
      visited[idx] = 1;
      while (q.length > 0) {
        const u = q.shift()!;
        comp.push(u);
        for (const v of undir[u]!) {
          if (!visited[v]) {
            visited[v] = 1;
            q.push(v);
          }
        }
      }
      comps.push(comp);
    }

    const pos: ([number, number] | null)[] = Array(n).fill(null);
    let cursorY = originY;

    for (const comp of comps) {
      const compSet = new Set(comp);
      const indeg = new Map<number, number>(comp.map((u) => [u, 0]));
      for (const u of comp) {
        for (const e of adj[u]!) {
          if (compSet.has(e.to)) indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1);
        }
      }
      const layerOf = new Map<number, number>();
      const q: number[] = comp.filter((u) => (indeg.get(u) ?? 0) === 0);
      if (q.length === 0) {
        const leftmost = [...comp].sort((a, b) => nodes[a]!.x - nodes[b]!.x)[0]!;
        q.push(leftmost);
      }
      for (const r of q) layerOf.set(r, 0);

      while (q.length > 0) {
        const u = q.shift()!;
        const lu = layerOf.get(u) ?? 0;
        for (const e of adj[u]!) {
          if (!compSet.has(e.to)) continue;
          const nextL = lu + 1;
          if (nextL > (layerOf.get(e.to) ?? 0) && nextL <= comp.length) {
            layerOf.set(e.to, nextL);
          }
          const d = (indeg.get(e.to) ?? 1) - 1;
          indeg.set(e.to, d);
          if (d === 0) q.push(e.to);
        }
      }
      for (const u of comp) if (!layerOf.has(u)) layerOf.set(u, 0);

      const maxL = Math.max(...Array.from(layerOf.values()));
      const layers: number[][] = Array.from({ length: maxL + 1 }, () => []);
      for (const u of comp) layers[layerOf.get(u) ?? 0]!.push(u);

      layers[0]!.sort((a, b) => nodes[a]!.y - nodes[b]!.y);
      const rank = new Map<number, number>();
      layers[0]!.forEach((u, i) => rank.set(u, i));

      for (let l = 1; l <= maxL; l++) {
        layers[l]!.sort((a, b) => {
          const bary = (u: number) => {
            const ps = rev[u]!.map((p) => rank.get(p)).filter((v): v is number => v !== undefined);
            return ps.length ? ps.reduce((s, v) => s + v, 0) / ps.length : nodes[u]!.y;
          };
          return bary(a) - bary(b);
        });
        layers[l]!.forEach((u, i) => rank.set(u, i));
      }

      const layerGapAfter = Array(maxL + 1).fill(baseGapX);
      for (let l = 0; l < maxL; l++) {
        let needed = baseGapX;
        for (const u of layers[l]!) {
          for (const e of adj[u]!) {
            if ((layerOf.get(e.to) ?? 0) > l) needed = Math.max(needed, e.clearance);
          }
        }
        layerGapAfter[l] = needed;
      }

      const layerHeights = layers.map((col) =>
        col.length === 0
          ? 0
          : col.reduce((s, u) => s + nodes[u]!.height, 0) + baseGapY * Math.max(0, col.length - 1)
      );
      const compH = Math.max(...layerHeights, 0);

      let colX = originX;
      for (let l = 0; l <= maxL; l++) {
        const col = layers[l]!;
        const colW = col.reduce((m, u) => Math.max(m, nodes[u]!.width), 0);
        let y = cursorY + (compH - layerHeights[l]!) * 0.5;
        for (const u of col) {
          pos[u] = [Math.round(colX), Math.round(y)];
          y += nodes[u]!.height + baseGapY;
        }
        colX += colW + layerGapAfter[l]!;
      }
      cursorY += compH + baseGapY * 2;
    }

    if (isolated.length > 0) {
      const cols = Math.max(1, Math.ceil(Math.sqrt(isolated.length)));
      let rowY = cursorY;
      for (let i = 0; i < isolated.length; i += cols) {
        const chunk = isolated.slice(i, i + cols);
        let colX = originX;
        let maxH = 0;
        for (const u of chunk) {
          pos[u] = [Math.round(colX), Math.round(rowY)];
          colX += nodes[u]!.width + baseGapX * 0.6;
          maxH = Math.max(maxH, nodes[u]!.height);
        }
        rowY += maxH + baseGapY;
      }
    }

    return nodes.map((nd, i) => ({
      id: nd.id,
      x: pos[i]?.[0] ?? nd.x,
      y: pos[i]?.[1] ?? nd.y,
    }));
  }


  public evaluate_expression(expr: string): ExprEvalResult {
    return evaluateExpressionLocal(expr);
  }

  public recognize_shape(points: InkPoint[]): RecognizedShape {
    return recognizeShapeLocal(points);
  }

  public classify_swipe(dx: number, dy: number, dtMs: number): SwipeGesture {
    return classifySwipeLocal(dx, dy, dtMs);
  }

  public analyze_board(
    nodes: LayoutNodeInput[],
    edges: LayoutEdgeInput[],
    tasks: TaskSummaryInput[]
  ): BoardAnalytics {
    return analyzeBoardLocal(nodes, edges, tasks);
  }

  public resolve_overlaps(nodes: LayoutNodeInput[], padding = 24): LayoutPosition[] {
    return resolveOverlapsLocal(nodes, padding);
  }

  public topological_sort_board(
    nodes: LayoutNodeInput[],
    edges: LayoutEdgeInput[]
  ): BoardTopoResult {
    return topologicalSortBoardLocal(nodes, edges);
  }

  public apply_spatial_diff(batch: SpatialDiffBatch): SpatialDiffSummary {
    let removed = 0;
    for (const id of batch.removes) {
      if (this.remove_rect(id)) removed++;
    }
    for (const r of batch.upserts) {
      this.upsert_rect(r.id, r.min_x, r.min_y, r.max_x - r.min_x, r.max_y - r.min_y, r.z_index);
    }
    return { upserted: batch.upserts.length, removed, total_indexed: this.byId.size };
  }

  public build_render_buffer(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    zoom: number
  ): Float32Array {
    const ids = this.viewport_cull(minX, minY, maxX, maxY);
    const rects = ids
      .map((id) => this.byId.get(id))
      .filter((r): r is SpatialRect => Boolean(r))
      .sort((a, b) => a.z_index - b.z_index);
    const lod = zoom < 0.22 ? 2 : zoom < 0.45 ? 1 : 0;
    const out = new Float32Array(rects.length * 6);
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i]!;
      const o = i * 6;
      out[o] = r.min_x;
      out[o + 1] = r.min_y;
      out[o + 2] = r.max_x - r.min_x;
      out[o + 3] = r.max_y - r.min_y;
      out[o + 4] = r.z_index;
      out[o + 5] = lod;
    }
    return out;
  }

  public propagate_data_flow(nodes: DataFlowNode[], edges: LayoutEdgeInput[]): DataFlowUpdate[] {
    return propagateDataFlowLocal(nodes, edges);
  }
}

function perpDist(p: InkPoint, a: InkPoint, b: InkPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function simplifyDP(points: InkPoint[], epsilon: number): InkPoint[] {
  if (points.length <= 2 || epsilon <= 0) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];

  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    if (end <= start + 1) continue;
    let maxDist = 0;
    let maxIdx = start;
    for (let i = start + 1; i < end; i++) {
      const d = perpDist(points[i]!, points[start]!, points[end]!);
      if (d > maxDist) {
        maxDist = d;
        maxIdx = i;
      }
    }
    if (maxDist > epsilon) {
      keep[maxIdx] = 1;
      stack.push([start, maxIdx], [maxIdx, end]);
    }
  }
  return points.filter((_, idx) => keep[idx] === 1);
}

function smoothCatmullRom(points: InkPoint[], subdivisions: number): InkPoint[] {
  if (points.length <= 2 || subdivisions <= 0) return points;
  const steps = Math.max(1, Math.min(16, subdivisions));
  const out: InkPoint[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(points.length - 1, i + 2)]!;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      out.push({ x, y, pressure: Math.max(0.05, Math.min(1, p1.pressure + (p2.pressure - p1.pressure) * t)) });
    }
  }
  out.push(points[points.length - 1]!);
  return out;
}

function buildStrokeOutline(points: InkPoint[], baseWidth: number): Point2D[] {
  if (points.length === 0) return [];
  const left: Point2D[] = [];
  const right: Point2D[] = [];
  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(points.length - 1, i + 1)]!;
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.max(1e-6, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const taper = i === 0 || i === points.length - 1 ? 0.35 : 1;
    const hw = Math.max(0.4, baseWidth * 0.5 * Math.max(0.15, Math.min(1, points[i]!.pressure)) * taper);
    left.push({ x: points[i]!.x + nx * hw, y: points[i]!.y + ny * hw });
    right.push({ x: points[i]!.x - nx * hw, y: points[i]!.y - ny * hw });
  }
  right.reverse();
  return left.concat(right);

}
