import type {
  InkPoint,
  LayoutEdgeInput,
  LayoutNodeInput,
  LayoutPosition,
  Point2D,
} from "../workers/fallback-engine";

export interface ExprEvalResult {
  ok: boolean;
  value: number;
  formatted: string;
  error: string | null;
}

export interface RecognizedShape {
  kind: "line" | "circle" | "rectangle" | "triangle" | "freehand";
  confidence: number;
  x: number;
  y: number;
  width: number;
  height: number;
  start: Point2D;
  end: Point2D;
}

export interface PinchCameraResult {
  x: number;
  y: number;
  zoom: number;
  scale_delta: number;
}

export interface SwipeGesture {
  direction: "left" | "right" | "up" | "down" | "none";
  velocity_px_per_ms: number;
  distance: number;
}

export interface TaskSummaryInput {
  done: boolean;
  priority: string;
  overdue: boolean;
}

export interface BoardAnalytics {
  node_count: number;
  edge_count: number;
  cluster_count: number;
  clusters: string[][];
  orphan_node_count: number;
  overlap_pair_count: number;
  avg_degree: number;
  total_tasks: number;
  completed_tasks: number;
  completion_pct: number;
  high_priority_open: number;
  overdue_tasks: number;
}

export interface BoardTopoResult {
  order: string[];
  has_cycle: boolean;
  cycle_node_ids: string[];
  max_depth: number;
}

/**
 * 1:1 TypeScript parity mirror of `crates/canvas-core/src/workflow.rs::evaluate_expression`.
 * Safe recursive-descent math parser (zero JS eval).
 */
export function evaluateExpressionLocal(expr: string): ExprEvalResult {
  const input = expr.trim();
  if (!input) {
    return { ok: false, value: 0, formatted: "0", error: "Empty expression" };
  }

  let pos = 0;
  const skipWs = () => {
    while (pos < input.length && /\s/.test(input[pos]!)) pos++;
  };
  const peek = () => (pos < input.length ? input[pos]! : "");

  const parseExpr = (): number => {
    let left = parseTerm();
    while (true) {
      skipWs();
      const c = peek();
      if (c === "+") {
        pos++;
        left += parseTerm();
      } else if (c === "-") {
        pos++;
        left -= parseTerm();
      } else {
        break;
      }
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (true) {
      skipWs();
      const c = peek();
      if (c === "*" || c === "×") {
        pos++;
        left *= parsePower();
      } else if (c === "/" || c === "÷") {
        pos++;
        const rhs = parsePower();
        if (Math.abs(rhs) < 1e-15) throw new Error("Division by zero");
        left /= rhs;
      } else if (c === "%") {
        pos++;
        const rhs = parsePower();
        if (Math.abs(rhs) < 1e-15) throw new Error("Modulo by zero");
        left %= rhs;
      } else {
        break;
      }
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    skipWs();
    if (peek() === "^") {
      pos++;
      return Math.pow(base, parsePower());
    }
    return base;
  };

  const parseUnary = (): number => {
    skipWs();
    const c = peek();
    if (c === "+") {
      pos++;
      return parseUnary();
    }
    if (c === "-") {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    skipWs();
    const c = peek();
    if (!c) throw new Error("Unexpected end of expression");
    if (c === "(") {
      pos++;
      const val = parseExpr();
      skipWs();
      if (peek() !== ")") throw new Error("Missing closing parenthesis");
      pos++;
      return val;
    }
    if (/[0-9.]/.test(c)) {
      const start = pos;
      let dot = false;
      while (pos < input.length) {
        const ch = input[pos]!;
        if (/[0-9]/.test(ch)) pos++;
        else if (ch === "." && !dot) {
          dot = true;
          pos++;
        } else break;
      }
      const num = Number(input.slice(start, pos));
      if (Number.isNaN(num)) throw new Error("Invalid number");
      return num;
    }
    if (/[a-zA-Z_]/.test(c)) {
      const start = pos;
      while (pos < input.length && /[a-zA-Z0-9_]/.test(input[pos]!)) pos++;
      const name = input.slice(start, pos).toLowerCase();
      skipWs();
      if (peek() === "(") {
        pos++;
        const args: number[] = [];
        skipWs();
        if (peek() !== ")") {
          while (true) {
            args.push(parseExpr());
            skipWs();
            if (peek() === ",") pos++;
            else break;
          }
        }
        if (peek() !== ")") throw new Error(`Missing ')' in ${name}()`);
        pos++;
        switch (name) {
          case "sqrt":
            if (args[0]! < 0) throw new Error("sqrt of negative");
            return Math.sqrt(args[0]!);
          case "abs":
            return Math.abs(args[0]!);
          case "round":
            return Math.round(args[0]!);
          case "floor":
            return Math.floor(args[0]!);
          case "ceil":
            return Math.ceil(args[0]!);
          case "sin":
            return Math.sin(args[0]!);
          case "cos":
            return Math.cos(args[0]!);
          case "tan":
            return Math.tan(args[0]!);
          case "ln":
            return Math.log(args[0]!);
          case "log10":
            return Math.log10(args[0]!);
          case "pow":
            return Math.pow(args[0]!, args[1]!);
          case "min":
            return Math.min(...args);
          case "max":
            return Math.max(...args);
          default:
            throw new Error(`Unknown function ${name}`);
        }
      }
      if (name === "pi") return Math.PI;
      if (name === "e") return Math.E;
      throw new Error(`Unknown identifier '${name}'`);
    }
    throw new Error(`Unexpected character '${c}'`);
  };

  try {
    const val = parseExpr();
    skipWs();
    if (pos < input.length) {
      return { ok: false, value: 0, formatted: "Err", error: `Unexpected token at ${pos}` };
    }
    if (!Number.isFinite(val)) {
      return { ok: false, value: 0, formatted: "Err", error: "Non-finite result" };
    }
    const formatted =
      Math.abs(val - Math.round(val)) < 1e-10 && Math.abs(val) < 1e15
        ? String(Math.round(val))
        : val.toFixed(8).replace(/0+$/, "").replace(/\.$/, "");
    return { ok: true, value: val, formatted, error: null };
  } catch (err) {
    return { ok: false, value: 0, formatted: "Err", error: (err as Error).message };
  }
}

/**
 * 1:1 TypeScript parity mirror of `crates/canvas-core/src/gesture.rs::recognize_shape`.
 */
export function recognizeShapeLocal(points: InkPoint[]): RecognizedShape {
  if (points.length < 3) {
    const p0 = points[0] ? { x: points[0].x, y: points[0].y } : { x: 0, y: 0 };
    const p1 = points[points.length - 1]
      ? { x: points[points.length - 1]!.x, y: points[points.length - 1]!.y }
      : p0;
    return {
      kind: "freehand",
      confidence: 0,
      x: Math.min(p0.x, p1.x),
      y: Math.min(p0.y, p1.y),
      width: Math.abs(p1.x - p0.x),
      height: Math.abs(p1.y - p0.y),
      start: p0,
      end: p1,
    };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let pathLen = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) {
      pathLen += Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y);
    }
  }

  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  const diag = Math.max(1, Math.hypot(width, height));
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const start = { x: first.x, y: first.y };
  const end = { x: last.x, y: last.y };
  const endDist = Math.hypot(last.x - first.x, last.y - first.y);

  if (pathLen > 24 && endDist / pathLen > 0.9) {
    return {
      kind: "line",
      confidence: Math.min(1, Math.max(0, endDist / pathLen)),
      x: minX,
      y: minY,
      width,
      height,
      start,
      end,
    };
  }

  const isClosed = endDist < diag * 0.38 && pathLen > diag * 1.8;
  if (isClosed && width > 18 && height > 18) {
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const rx = width * 0.5;
    const ry = height * 0.5;
    let ellipseErr = 0;
    let rectErr = 0;
    for (const p of points) {
      const nx = (p.x - cx) / rx;
      const ny = (p.y - cy) / ry;
      ellipseErr += Math.abs(Math.hypot(nx, ny) - 1);
      const dEdge = Math.min(Math.min(Math.abs(p.x - minX), Math.abs(maxX - p.x)), Math.min(Math.abs(p.y - minY), Math.abs(maxY - p.y)));
      rectErr += dEdge / Math.max(1, Math.min(rx, ry));
    }
    const avgEllipse = ellipseErr / points.length;
    const avgRect = rectErr / points.length;

    // Count sharp corners
    let corners = 0;
    if (points.length >= 8) {
      const step = Math.max(2, Math.floor(points.length / 16));
      let lastCorner = 0;
      for (let i = step; i < points.length - step; i++) {
        const ax = points[i]!.x - points[i - step]!.x;
        const ay = points[i]!.y - points[i - step]!.y;
        const bx = points[i + step]!.x - points[i]!.x;
        const by = points[i + step]!.y - points[i]!.y;
        const la = Math.hypot(ax, ay);
        const lb = Math.hypot(bx, by);
        if (la < 4 || lb < 4) continue;
        const cosA = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)));
        const deg = (Math.acos(cosA) * 180) / Math.PI;
        if (deg > 52 && i - lastCorner >= step) {
          corners++;
          lastCorner = i;
        }
      }
    }

    if (avgEllipse < 0.22 && avgEllipse < avgRect) {
      return {
        kind: "circle",
        confidence: Math.min(0.99, Math.max(0.55, 1 - avgEllipse)),
        x: minX,
        y: minY,
        width,
        height,
        start,
        end,
      };
    }
    if (avgRect < 0.26 && corners >= 3) {
      return {
        kind: corners === 3 && avgRect > 0.14 ? "triangle" : "rectangle",
        confidence: Math.min(0.98, Math.max(0.55, 1 - avgRect)),
        x: minX,
        y: minY,
        width,
        height,
        start,
        end,
      };
    }
    if (corners === 3) {
      return { kind: "triangle", confidence: 0.72, x: minX, y: minY, width, height, start, end };
    }
  }

  return { kind: "freehand", confidence: 0.4, x: minX, y: minY, width, height, start, end };
}

/**
 * 1:1 TypeScript parity mirror of `crates/canvas-core/src/gesture.rs::solve_pinch_zoom`.
 */
export function solvePinchZoomLocal(
  p1Prev: Point2D,
  p2Prev: Point2D,
  p1Curr: Point2D,
  p2Curr: Point2D,
  camX: number,
  camY: number,
  camZoom: number,
  minZoom = 0.15,
  maxZoom = 4.0
): PinchCameraResult {
  const prevMidX = (p1Prev.x + p2Prev.x) * 0.5;
  const prevMidY = (p1Prev.y + p2Prev.y) * 0.5;
  const currMidX = (p1Curr.x + p2Curr.x) * 0.5;
  const currMidY = (p1Curr.y + p2Curr.y) * 0.5;

  const prevDist = Math.max(1, Math.hypot(p2Prev.x - p1Prev.x, p2Prev.y - p1Prev.y));
  const currDist = Math.max(1, Math.hypot(p2Curr.x - p1Curr.x, p2Curr.y - p1Curr.y));
  const scaleDelta = Math.max(0.5, Math.min(2.0, currDist / prevDist));
  const nextZoom = Math.max(minZoom, Math.min(maxZoom, camZoom * scaleDelta));

  const worldX = (prevMidX - camX) / Math.max(1e-6, camZoom);
  const worldY = (prevMidY - camY) / Math.max(1e-6, camZoom);

  return {
    x: currMidX - worldX * nextZoom,
    y: currMidY - worldY * nextZoom,
    zoom: nextZoom,
    scale_delta: scaleDelta,
  };
}

/**
 * 1:1 TypeScript parity mirror of `crates/canvas-core/src/gesture.rs::classify_swipe`.
 */
export function classifySwipeLocal(dx: number, dy: number, dtMs: number): SwipeGesture {
  const distance = Math.hypot(dx, dy);
  const velocity = distance / Math.max(1, dtMs);
  if (distance < 48 || velocity < 0.15) {
    return { direction: "none", velocity_px_per_ms: velocity, distance };
  }
  const direction =
    Math.abs(dx) >= Math.abs(dy)
      ? dx > 0
        ? "right"
        : "left"
      : dy > 0
        ? "down"
        : "up";
  return { direction, velocity_px_per_ms: velocity, distance };
}

/**
 * 1:1 TypeScript parity mirror of `crates/canvas-core/src/analytics.rs::analyze_board`.
 */
export function analyzeBoardLocal(
  nodes: LayoutNodeInput[],
  edges: LayoutEdgeInput[],
  tasks: TaskSummaryInput[]
): BoardAnalytics {
  const nodeIds = new Set(nodes.map((n) => n.id));
  const adj = new Map<string, string[]>();
  for (const n of nodes) adj.set(n.id, []);

  let validEdges = 0;
  for (const e of edges) {
    if (nodeIds.has(e.from_id) && nodeIds.has(e.to_id) && e.from_id !== e.to_id) {
      validEdges++;
      adj.get(e.from_id)!.push(e.to_id);
      adj.get(e.to_id)!.push(e.from_id);
    }
  }

  const visited = new Set<string>();
  const clusters: string[][] = [];
  for (const n of nodes) {
    if (visited.has(n.id)) continue;
    const comp: string[] = [];
    const queue = [n.id];
    visited.add(n.id);
    while (queue.length > 0) {
      const u = queue.shift()!;
      comp.push(u);
      for (const v of adj.get(u) ?? []) {
        if (!visited.has(v)) {
          visited.add(v);
          queue.push(v);
        }
      }
    }
    clusters.push(comp);
  }

  let orphanCount = 0;
  for (const n of nodes) {
    if ((adj.get(n.id)?.length ?? 0) === 0) orphanCount++;
  }

  let overlapCount = 0;
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i]!;
    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j]!;
      if (a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y) {
        overlapCount++;
      }
    }
  }

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.done).length;

  return {
    node_count: nodes.length,
    edge_count: validEdges,
    cluster_count: clusters.length,
    clusters,
    orphan_node_count: orphanCount,
    overlap_pair_count: overlapCount,
    avg_degree: nodes.length === 0 ? 0 : (validEdges * 2) / nodes.length,
    total_tasks: totalTasks,
    completed_tasks: completedTasks,
    completion_pct: totalTasks === 0 ? 0 : (completedTasks / totalTasks) * 100,
    high_priority_open: tasks.filter((t) => !t.done && t.priority === "high").length,
    overdue_tasks: tasks.filter((t) => !t.done && t.overdue).length,
  };
}

/**
 * 1:1 TypeScript parity mirror of `crates/canvas-core/src/analytics.rs::resolve_overlaps`.
 */
export function resolveOverlapsLocal(nodes: LayoutNodeInput[], padding = 24): LayoutPosition[] {
  if (nodes.length <= 1) {
    return nodes.map((n) => ({ id: n.id, x: n.x, y: n.y }));
  }
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const pad = Math.max(8, padding);

  for (let iter = 0; iter < 18; iter++) {
    let anyOverlap = false;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const aw = nodes[i]!.width + pad;
        const ah = nodes[i]!.height + pad;
        const bw = nodes[j]!.width + pad;
        const bh = nodes[j]!.height + pad;
        const dx = xs[j]! + bw * 0.5 - (xs[i]! + aw * 0.5);
        const dy = ys[j]! + bh * 0.5 - (ys[i]! + ah * 0.5);
        const ox = (aw + bw) * 0.5 - Math.abs(dx);
        const oy = (ah + bh) * 0.5 - Math.abs(dy);
        if (ox > 0 && oy > 0) {
          anyOverlap = true;
          if (ox < oy) {
            const push = ox * 0.5 + 1;
            const dir = dx >= 0 ? 1 : -1;
            xs[i]! -= dir * push;
            xs[j]! += dir * push;
          } else {
            const push = oy * 0.5 + 1;
            const dir = dy >= 0 ? 1 : -1;
            ys[i]! -= dir * push;
            ys[j]! += dir * push;
          }
        }
      }
    }
    if (!anyOverlap) break;
  }

  return nodes.map((n, i) => ({ id: n.id, x: Math.round(xs[i]!), y: Math.round(ys[i]!) }));
}

/**
 * 1:1 TypeScript parity mirror of `crates/canvas-core/src/workflow.rs::topological_sort_board`.
 */
export function topologicalSortBoardLocal(
  nodes: LayoutNodeInput[],
  edges: LayoutEdgeInput[]
): BoardTopoResult {
  const nodeSet = new Set(nodes.map((n) => n.id));
  const inDeg = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  for (const n of nodes) inDeg.set(n.id, 0);
  for (const e of edges) {
    if (nodeSet.has(e.from_id) && nodeSet.has(e.to_id) && e.from_id !== e.to_id) {
      inDeg.set(e.to_id, (inDeg.get(e.to_id) ?? 0) + 1);
      const list = outgoing.get(e.from_id) ?? [];
      list.push(e.to_id);
      outgoing.set(e.from_id, list);
    }
  }

  const q: string[] = [];
  for (const n of nodes) {
    if ((inDeg.get(n.id) ?? 0) === 0) q.push(n.id);
  }

  const order: string[] = [];
  const depth = new Map<string, number>();
  while (q.length > 0) {
    const u = q.shift()!;
    order.push(u);
    const du = depth.get(u) ?? 1;
    for (const v of outgoing.get(u) ?? []) {
      depth.set(v, Math.max(depth.get(v) ?? 1, du + 1));
      const d = (inDeg.get(v) ?? 1) - 1;
      inDeg.set(v, d);
      if (d === 0) q.push(v);
    }
  }

  const visited = new Set(order);
  const cycleNodeIds = nodes.filter((n) => !visited.has(n.id)).map((n) => n.id);
  let maxDepth = nodes.length === 0 ? 0 : 1;
  for (const d of depth.values()) maxDepth = Math.max(maxDepth, d);

  return {
    order,
    has_cycle: cycleNodeIds.length > 0,
    cycle_node_ids: cycleNodeIds,
    max_depth: maxDepth,
  };
}

export interface DataFlowNode {
  id: string;
  kind: "checklist" | "counter" | "calculator" | "other";
  value: number;
  expr?: string | null;
}

export interface DataFlowUpdate {
  id: string;
  value: number;
  formatted: string;
  source_count: number;
}

export interface SpatialDiffBatch {
  upserts: { id: string; min_x: number; min_y: number; max_x: number; max_y: number; z_index: number }[];
  removes: string[];
}

export interface SpatialDiffSummary {
  upserted: number;
  removed: number;
  total_indexed: number;
}

/**
 * 1:1 TypeScript parity mirror of `crates/canvas-core/src/workflow.rs::propagate_data_flow`.
 */
export function propagateDataFlowLocal(
  nodes: DataFlowNode[],
  edges: LayoutEdgeInput[]
): DataFlowUpdate[] {
  const layoutNodes: LayoutNodeInput[] = nodes.map((n) => ({
    id: n.id,
    x: 0,
    y: 0,
    width: 100,
    height: 100,
  }));
  const topo = topologicalSortBoardLocal(layoutNodes, edges);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const incoming = new Map<string, string[]>();
  for (const e of edges) {
    if (byId.has(e.from_id) && byId.has(e.to_id) && e.from_id !== e.to_id) {
      const list = incoming.get(e.to_id) ?? [];
      list.push(e.from_id);
      incoming.set(e.to_id, list);
    }
  }

  const liveValues = new Map(nodes.map((n) => [n.id, n.value]));
  const updates: DataFlowUpdate[] = [];

  for (const id of topo.order) {
    const node = byId.get(id);
    const parents = incoming.get(id);
    if (!node || !parents || parents.length === 0) continue;
    const parentVals = parents.map((p) => liveValues.get(p) ?? 0);
    const sum = parentVals.reduce((a, b) => a + b, 0);
    const count = parentVals.length;
    const avg = sum / count;
    const first = parentVals[0] ?? 0;

    let computed: number | null = null;
    if (node.kind === "counter") {
      computed = Math.round(sum);
    } else if (node.kind === "calculator") {
      const template = (node.expr ?? "sum").trim() || "sum";
      const substituted = template
        .replace(/\binput\b/g, `(${first})`)
        .replace(/\bsum\b/g, `(${sum})`)
        .replace(/\bavg\b/g, `(${avg})`)
        .replace(/\bcount\b/g, `(${count})`);
      const ev = evaluateExpressionLocal(substituted);
      computed = ev.ok ? ev.value : sum;
    }

    if (computed !== null) {
      liveValues.set(id, computed);
      const formatted =
        Math.abs(computed - Math.round(computed)) < 1e-10 && Math.abs(computed) < 1e15
          ? String(Math.round(computed))
          : computed.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
      updates.push({ id, value: computed, formatted, source_count: count });
    }
  }
  return updates;
}

export interface GamificationInput {
  completed_tasks: number;
  high_priority_done: number;
  total_nodes: number;
  total_edges: number;
  focus_minutes: number;
  streak_actions: number;
  rust_wasm_active: boolean;
}

export interface AchievementBadge {
  id: string;
  title: string;
  description: string;
  icon: string;
  unlocked: boolean;
}

export interface GamificationState {
  total_xp: number;
  level: number;
  rank_title: string;
  xp_in_level: number;
  xp_for_next_level: number;
  progress_pct: number;
  combo_multiplier: number;
  badges: AchievementBadge[];
  unlocked_count: number;
}

/**
 * 1:1 TypeScript parity mirror of `crates/canvas-core/src/gamify.rs::compute_gamification_state`.
 */
export function computeGamificationLocal(input: GamificationInput): GamificationState {
  const combo_multiplier = Math.min(2.5, 1.0 + Math.min(10, input.streak_actions) * 0.15);
  const base_xp =
    input.completed_tasks * 25 +
    input.high_priority_done * 20 +
    input.total_nodes * 5 +
    input.total_edges * 8 +
    input.focus_minutes * 4;
  const total_xp = Math.round(base_xp * combo_multiplier);

  let level = 1;
  let remaining = total_xp;
  while (level < 99) {
    const needed = 120 * level;
    if (remaining >= needed) {
      remaining -= needed;
      level++;
    } else break;
  }
  const xp_for_next_level = 120 * level;
  const progress_pct = Math.max(0, Math.min(100, (remaining / xp_for_next_level) * 100));

  const rank_title =
    level === 1
      ? "Spark Seeker"
      : level <= 3
        ? "Idea Mapper"
        : level <= 5
          ? "Flow Architect"
          : level <= 8
            ? "Hyperfocus Wizard"
            : level <= 12
              ? "Spatial Commander"
              : "Rust Grandmaster";

  const badges: AchievementBadge[] = [
    { id: "first-spark", title: "First Spark", description: "Place 3+ cards on your spatial OS", icon: "⚡", unlocked: input.total_nodes >= 3 },
    { id: "task-crusher", title: "Task Crusher", description: "Complete 3+ tasks across checklists or Kanban", icon: "✅", unlocked: input.completed_tasks >= 3 },
    { id: "graph-weaver", title: "Graph Weaver", description: "Connect 3+ cards with live arrows", icon: "🕸️", unlocked: input.total_edges >= 3 },
    { id: "hyperfocus-hero", title: "Hyperfocus Hero", description: "Log 5+ minutes in Hyperfocus Pomodoro mode", icon: "🧠", unlocked: input.focus_minutes >= 5 },
    { id: "combo-fire", title: "On Fire (2x Combo)", description: "Chain 7+ actions in a single flow session", icon: "🔥", unlocked: input.streak_actions >= 7 },
    { id: "rust-native", title: "Bare-Metal Rust", description: "Run the compiled Rust/WASM spatial core", icon: "🦀", unlocked: input.rust_wasm_active },
  ];

  return {
    total_xp,
    level,
    rank_title,
    xp_in_level: remaining,
    xp_for_next_level,
    progress_pct,
    combo_multiplier,
    badges,
    unlocked_count: badges.filter((b) => b.unlocked).length,
  };
}
