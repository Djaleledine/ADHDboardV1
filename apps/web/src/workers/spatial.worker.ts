/// <reference lib="webworker" />
import type {
  BatchEdgeRequest,
  CameraState,
  CueEngineRuleInput,
  DataFlowNode,
  DataFlowV2Diagnostic,
  DataFlowV2Edge,
  DataFlowV2Node,
  DataFlowV2Result,
  DataFlowV2Update,
  FormulaEvalResult,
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
  | { id: number; type: "evaluateFormulaWithVars"; expr: string; vars: Record<string, number> }
  | { id: number; type: "topologicalSortBoard"; nodes: LayoutNodeInput[]; edges: LayoutEdgeInput[] }
  | { id: number; type: "applySpatialDiff"; batch: SpatialDiffBatch }
  | { id: number; type: "buildRenderBuffer"; minX: number; minY: number; maxX: number; maxY: number; zoom: number }
  | { id: number; type: "propagateDataFlow"; nodes: DataFlowNode[]; edges: LayoutEdgeInput[] }
  | {
      id: number;
      type: "propagateDataFlowV2";
      nodes: DataFlowV2Node[];
      edges: DataFlowV2Edge[];
      vars: Record<string, number>;
      changedNodeIds: string[];
    }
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
  evaluate_formula_with_vars?(expr: string, vars: Record<string, number>): unknown;
  topological_sort_board(nodes: LayoutNodeInput[], edges: LayoutEdgeInput[]): unknown;
  apply_spatial_diff(batch: SpatialDiffBatch): unknown;
  build_render_buffer(minX: number, minY: number, maxX: number, maxY: number, zoom: number): Float32Array;
  propagate_data_flow(nodes: DataFlowNode[], edges: LayoutEdgeInput[]): unknown;
  propagate_data_flow_v2?(
    nodes: DataFlowV2Node[],
    edges: DataFlowV2Edge[],
    vars: Record<string, number>,
    changedIds: string[]
  ): unknown;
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

function formatNumberFallback(v: number): string {
  if (Math.abs(v - Math.round(v)) < 1e-10 && Math.abs(v) < 1e15) {
    return String(Math.round(v));
  }
  return v.toFixed(8).replace(/0+$/, "").replace(/\.$/, "");
}

type FallbackTok =
  | { k: "num"; v: number; p: number }
  | { k: "id"; v: string; p: number }
  | { k: "op"; v: string; p: number }
  | { k: "eof"; p: number };

class FallbackEvalErr extends Error {
  public readonly code: string;
  public readonly tip: string;
  public readonly missingVars: string[];

  constructor(code: string, message: string, tip: string, missingVars: string[] = []) {
    super(message);
    this.code = code;
    this.tip = tip;
    this.missingVars = missingVars;
  }
}

function tokenizeFormulaFallback(input: string): FallbackTok[] {
  const toks: FallbackTok[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i]!;
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    const start = i;
    const two = input.slice(i, i + 2);
    if (two === ">=" || two === "<=" || two === "==" || two === "!=") {
      toks.push({ k: "op", v: two, p: start });
      i += 2;
      continue;
    }
    if (ch === "=") {
      throw new FallbackEvalErr(
        "FORMULA_SYNTAX",
        `Unexpected '=' at position ${start}`,
        "Use '==' to compare two values for equality."
      );
    }
    if (ch === "!") {
      throw new FallbackEvalErr(
        "FORMULA_SYNTAX",
        `Unexpected '!' at position ${start}`,
        "Use '!=' to test inequality."
      );
    }
    if ("+-*/÷×%^(),<>".includes(ch)) {
      toks.push({ k: "op", v: ch === "×" ? "*" : ch === "÷" ? "/" : ch, p: start });
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let seenDot = false;
      while (i < input.length) {
        const c = input[i]!;
        if (/[0-9]/.test(c)) {
          i += 1;
        } else if (c === "." && !seenDot) {
          seenDot = true;
          i += 1;
        } else {
          break;
        }
      }
      const raw = input.slice(start, i);
      const val = Number(raw);
      if (!Number.isFinite(val)) {
        throw new FallbackEvalErr(
          "FORMULA_SYNTAX",
          `Invalid number '${raw}' at position ${start}`,
          "Write numeric literals like 42 or 3.14."
        );
      }
      toks.push({ k: "num", v: val, p: start });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i]!)) {
        i += 1;
      }
      toks.push({ k: "id", v: input.slice(start, i), p: start });
      continue;
    }
    throw new FallbackEvalErr(
      "FORMULA_SYNTAX",
      `Unexpected character '${ch}' at position ${start}`,
      "Use numbers, variable names, operators (+ - * / % ^), comparisons, or supported functions."
    );
  }
  toks.push({ k: "eof", p: input.length });
  return toks;
}

function evaluateFormulaFallback(expr: string, vars: Record<string, number>): FormulaEvalResult {
  const trimmed = expr.trim();
  if (!trimmed) {
    return {
      ok: false,
      value: 0,
      formatted: "0",
      error_code: "FORMULA_SYNTAX",
      error_message: "Empty formula",
      tip: "Enter a number, variable name, or expression such as SUM(a, b) * 2.",
      missing_vars: [],
    };
  }
  try {
    const toks = tokenizeFormulaFallback(trimmed);
    let pos = 0;
    const peek = (): FallbackTok => toks[pos] ?? toks[toks.length - 1]!;
    const advance = (): FallbackTok => {
      const t = peek();
      if (pos < toks.length - 1) pos += 1;
      return t;
    };

    const skipArg = (): void => {
      let depth = 0;
      let saw = false;
      for (;;) {
        const t = peek();
        if (t.k === "op" && t.v === "(") {
          depth += 1;
          saw = true;
          advance();
        } else if (t.k === "op" && t.v === ")") {
          if (depth === 0) {
            if (!saw) throw new FallbackEvalErr("FORMULA_SYNTAX", "Missing argument in IF()", "Write IF(condition, when_true, when_false).");
            return;
          }
          depth -= 1;
          saw = true;
          advance();
        } else if (t.k === "op" && t.v === "," && depth === 0) {
          if (!saw) throw new FallbackEvalErr("FORMULA_SYNTAX", "Empty argument in IF()", "Write IF(condition, when_true, when_false).");
          return;
        } else if (t.k === "eof") {
          throw new FallbackEvalErr("FORMULA_SYNTAX", "Missing ')' in IF()", "Close all parentheses in IF(condition, when_true, when_false).");
        } else {
          saw = true;
          advance();
        }
      }
    };

    const parseComparison = (): number => {
      let left = parseAdditive();
      for (;;) {
        const t = peek();
        if (t.k !== "op" || !["<", ">", "<=", ">=", "==", "!="].includes(t.v)) break;
        advance();
        const right = parseAdditive();
        if (t.v === ">") left = left > right ? 1 : 0;
        else if (t.v === "<") left = left < right ? 1 : 0;
        else if (t.v === ">=") left = left >= right ? 1 : 0;
        else if (t.v === "<=") left = left <= right ? 1 : 0;
        else if (t.v === "==") left = Math.abs(left - right) < 1e-12 ? 1 : 0;
        else left = Math.abs(left - right) >= 1e-12 ? 1 : 0;
      }
      return left;
    };

    const parseAdditive = (): number => {
      let left = parseMultiplicative();
      for (;;) {
        const t = peek();
        if (t.k === "op" && t.v === "+") {
          advance();
          left += parseMultiplicative();
        } else if (t.k === "op" && t.v === "-") {
          advance();
          left -= parseMultiplicative();
        } else {
          break;
        }
      }
      return left;
    };

    const parseMultiplicative = (): number => {
      let left = parsePower();
      for (;;) {
        const t = peek();
        if (t.k === "op" && t.v === "*") {
          advance();
          left *= parsePower();
        } else if (t.k === "op" && t.v === "/") {
          advance();
          const rhs = parsePower();
          if (Math.abs(rhs) < 1e-15) {
            throw new FallbackEvalErr("DIV_BY_ZERO", "Division by zero", "Guard the divisor using IF(divisor == 0, 0, a / divisor).");
          }
          left /= rhs;
        } else if (t.k === "op" && t.v === "%") {
          advance();
          const rhs = parsePower();
          if (Math.abs(rhs) < 1e-15) {
            throw new FallbackEvalErr("DIV_BY_ZERO", "Modulo by zero", "Ensure the modulo divisor is non-zero or guard with IF().");
          }
          left %= rhs;
        } else {
          break;
        }
      }
      return left;
    };

    const parsePower = (): number => {
      const base = parseUnary();
      const t = peek();
      if (t.k === "op" && t.v === "^") {
        advance();
        return Math.pow(base, parsePower());
      }
      return base;
    };

    const parseUnary = (): number => {
      const t = peek();
      if (t.k === "op" && t.v === "+") {
        advance();
        return parseUnary();
      }
      if (t.k === "op" && t.v === "-") {
        advance();
        return -parseUnary();
      }
      return parsePrimary();
    };

    const parsePrimary = (): number => {
      const t = peek();
      if (t.k === "op" && t.v === "(") {
        advance();
        const val = parseComparison();
        const close = peek();
        if (close.k !== "op" || close.v !== ")") {
          throw new FallbackEvalErr("FORMULA_SYNTAX", "Missing closing parenthesis", "Match every '(' with a closing ')'.");
        }
        advance();
        return val;
      }
      if (t.k === "num") {
        advance();
        return t.v;
      }
      if (t.k === "id") {
        advance();
        const next = peek();
        if (next.k === "op" && next.v === "(") {
          advance();
          const fn = t.v.toLowerCase();
          if (fn === "if") {
            const cond = parseComparison();
            const c1 = peek();
            if (c1.k !== "op" || c1.v !== ",") {
              throw new FallbackEvalErr("FORMULA_SYNTAX", "IF() expects 3 arguments: IF(cond, a, b)", "Separate condition, true-branch, and false-branch with commas.");
            }
            advance();
            let out: number;
            if (Math.abs(cond) > 1e-12) {
              out = parseComparison();
              const c2 = peek();
              if (c2.k !== "op" || c2.v !== ",") {
                throw new FallbackEvalErr("FORMULA_SYNTAX", "IF() expects 3 arguments: IF(cond, a, b)", "Provide a fallback value as the third argument to IF().");
              }
              advance();
              skipArg();
            } else {
              skipArg();
              const c2 = peek();
              if (c2.k !== "op" || c2.v !== ",") {
                throw new FallbackEvalErr("FORMULA_SYNTAX", "IF() expects 3 arguments: IF(cond, a, b)", "Provide a fallback value as the third argument to IF().");
              }
              advance();
              out = parseComparison();
            }
            const rp = peek();
            if (rp.k !== "op" || rp.v !== ")") {
              throw new FallbackEvalErr("FORMULA_SYNTAX", "Missing ')' in IF()", "Close IF(cond, a, b) with ')'.");
            }
            advance();
            return out;
          }
          const args: number[] = [];
          if (!(peek().k === "op" && (peek() as { k: "op"; v: string }).v === ")")) {
            for (;;) {
              args.push(parseComparison());
              const sep = peek();
              if (sep.k === "op" && sep.v === ",") {
                advance();
              } else {
                break;
              }
            }
          }
          const close = peek();
          if (close.k !== "op" || close.v !== ")") {
            throw new FallbackEvalErr("FORMULA_SYNTAX", `Missing ')' in ${t.v}()`, `Close the argument list for ${t.v}() with ')'.`);
          }
          advance();
          if (fn === "sum") return args.reduce((a, b) => a + b, 0);
          if (fn === "avg") {
            if (args.length === 0) throw new FallbackEvalErr("FORMULA_SYNTAX", "AVG() requires at least 1 argument", "Pass one or more numbers or variables.");
            return args.reduce((a, b) => a + b, 0) / args.length;
          }
          if (fn === "min") {
            if (args.length === 0) throw new FallbackEvalErr("FORMULA_SYNTAX", "MIN() requires at least 1 argument", "Pass one or more values.");
            return Math.min(...args);
          }
          if (fn === "max") {
            if (args.length === 0) throw new FallbackEvalErr("FORMULA_SYNTAX", "MAX() requires at least 1 argument", "Pass one or more values.");
            return Math.max(...args);
          }
          if (fn === "abs" && args.length === 1) return Math.abs(args[0]!);
          if (fn === "round" && args.length === 1) return Math.round(args[0]!);
          if (fn === "round" && args.length === 2) {
            const factor = Math.pow(10, Math.round(args[1]!));
            return Math.round(args[0]! * factor) / factor;
          }
          if (fn === "clamp" && args.length === 3) {
            if (args[1]! > args[2]!) {
              throw new FallbackEvalErr("FORMULA_SYNTAX", "CLAMP(x, min, max) requires min <= max", "Swap the min and max bounds.");
            }
            return Math.min(Math.max(args[0]!, args[1]!), args[2]!);
          }
          if (fn === "sqrt" && args.length === 1) return Math.sqrt(args[0]!);
          if (fn === "floor" && args.length === 1) return Math.floor(args[0]!);
          if (fn === "ceil" && args.length === 1) return Math.ceil(args[0]!);
          if (fn === "sin" && args.length === 1) return Math.sin(args[0]!);
          if (fn === "cos" && args.length === 1) return Math.cos(args[0]!);
          if (fn === "tan" && args.length === 1) return Math.tan(args[0]!);
          if (fn === "ln" && args.length === 1) return Math.log(args[0]!);
          if (fn === "log10" && args.length === 1) return Math.log10(args[0]!);
          if (fn === "pow" && args.length === 2) return Math.pow(args[0]!, args[1]!);
          throw new FallbackEvalErr(
            "FORMULA_SYNTAX",
            `Unknown function or invalid arity: ${t.v}(${args.length})`,
            "Supported functions: SUM, AVG, MIN, MAX, ABS, ROUND, CLAMP, IF, sqrt, floor, ceil, pow."
          );
        }
        if (Object.prototype.hasOwnProperty.call(vars, t.v)) {
          return vars[t.v]!;
        }
        const lower = t.v.toLowerCase();
        if (lower === "pi") return Math.PI;
        if (lower === "e") return Math.E;
        const avail = Object.keys(vars).sort().slice(0, 6);
        throw new FallbackEvalErr(
          "UNKNOWN_VARIABLE",
          `Unknown variable '${t.v}'`,
          avail.length > 0
            ? `Check spelling of '${t.v}' or bind it on the board. Available: ${avail.join(", ")}.`
            : `Define variable '${t.v}' or connect a card exposing it before referencing it.`,
          [t.v]
        );
      }
      throw new FallbackEvalErr("FORMULA_SYNTAX", "Unexpected token in formula", "Expected a number, variable name, function call, or '('.");
    };

    const value = parseComparison();
    if (peek().k !== "eof") {
      throw new FallbackEvalErr("FORMULA_SYNTAX", `Unexpected token at position ${peek().p}`, "Check for missing operators or extra closing parentheses.");
    }
    if (!Number.isFinite(value)) {
      throw new FallbackEvalErr("DIV_BY_ZERO", "Result is not finite (division by zero or overflow)", "Guard denominators with IF(divisor == 0, 0, numerator / divisor).");
    }
    return {
      ok: true,
      value,
      formatted: formatNumberFallback(value),
      error_code: null,
      error_message: null,
      tip: null,
      missing_vars: [],
    };
  } catch (err) {
    if (err instanceof FallbackEvalErr) {
      return {
        ok: false,
        value: 0,
        formatted: "Err",
        error_code: err.code,
        error_message: err.message,
        tip: err.tip,
        missing_vars: err.missingVars,
      };
    }
    return {
      ok: false,
      value: 0,
      formatted: "Err",
      error_code: "FORMULA_SYNTAX",
      error_message: err instanceof Error ? err.message : String(err),
      tip: "Check formula syntax and variable references.",
      missing_vars: [],
    };
  }
}

function propagateDataFlowV2Fallback(
  nodes: DataFlowV2Node[],
  edges: DataFlowV2Edge[],
  vars: Record<string, number>,
  changedNodeIds: string[]
): DataFlowV2Result {
  const byId = new Map<string, DataFlowV2Node>(nodes.map((n) => [n.id, n]));
  const changedSet = new Set(changedNodeIds.filter((id) => byId.has(id)));
  const liveValues = new Map<string, number>(nodes.map((n) => [n.id, n.value]));
  const liveVars: Record<string, number> = { ...vars };
  const variableUpdates: Record<string, number> = {};
  const diagnostics: DataFlowV2Diagnostic[] = [];
  const updatesById = new Map<string, DataFlowV2Update>();

  const activeEdges = edges.filter(
    (e) => !e.paused && e.from_id !== e.to_id && byId.has(e.from_id) && byId.has(e.to_id)
  );

  for (const n of nodes) {
    const vn = n.variable_name?.trim();
    if (vn && (changedSet.has(n.id) || !(vn in liveVars))) {
      liveVars[vn] = n.value;
      if (changedSet.has(n.id)) variableUpdates[vn] = n.value;
    }
  }
  for (const e of activeEdges) {
    const ev = e.variable_name?.trim();
    if (!ev) continue;
    if (changedSet.has(e.from_id)) {
      const val = liveValues.get(e.from_id) ?? 0;
      liveVars[ev] = val;
      variableUpdates[ev] = val;
    } else if (e.mode === "two-way" && changedSet.has(e.to_id)) {
      const val = liveValues.get(e.to_id) ?? 0;
      liveVars[ev] = val;
      variableUpdates[ev] = val;
    }
  }

  // Phase 1: Two-way BFS outward from changedNodeIds with visited guard
  const twoWayAdj = new Map<string, Array<{ peer: string; edge: DataFlowV2Edge }>>();
  for (const e of activeEdges) {
    if (e.mode !== "two-way") continue;
    if (!twoWayAdj.has(e.from_id)) twoWayAdj.set(e.from_id, []);
    if (!twoWayAdj.has(e.to_id)) twoWayAdj.set(e.to_id, []);
    twoWayAdj.get(e.from_id)!.push({ peer: e.to_id, edge: e });
    twoWayAdj.get(e.to_id)!.push({ peer: e.from_id, edge: e });
  }
  const visitedTwoWay = new Set<string>();
  const touchedTwoWayEdges = new Set<string>();
  const queue: string[] = [];
  for (const cid of changedSet) {
    if (!visitedTwoWay.has(cid)) {
      visitedTwoWay.add(cid);
      queue.push(cid);
    }
  }
  while (queue.length > 0) {
    const u = queue.shift()!;
    const srcVal = liveValues.get(u) ?? 0;
    for (const { peer, edge } of twoWayAdj.get(u) ?? []) {
      touchedTwoWayEdges.add(edge.id);
      if (visitedTwoWay.has(peer)) continue;
      visitedTwoWay.add(peer);
      const target = byId.get(peer);
      if (!target) continue;
      if (target.locked) {
        diagnostics.push({
          code: "TARGET_LOCKED",
          message: `Cannot sync locked node '${peer}'`,
          tip: "Unlock the target card or switch this binding to paused.",
          node_id: peer,
          edge_id: edge.id,
        });
        continue;
      }
      const nextVal = target.kind === "counter" ? Math.round(srcVal) : srcVal;
      liveValues.set(peer, nextVal);
      const tn = target.variable_name?.trim();
      if (tn) {
        liveVars[tn] = nextVal;
        variableUpdates[tn] = nextVal;
      }
      const en = edge.variable_name?.trim();
      if (en) {
        liveVars[en] = nextVal;
        variableUpdates[en] = nextVal;
      }
      updatesById.set(peer, {
        id: peer,
        value: nextVal,
        formatted: formatNumberFallback(nextVal),
        source_count: 1,
        error: null,
      });
      queue.push(peer);
    }
  }

  // Phase 2: Directed topological sort for one-way and untouched two-way edges
  const directedEdges = activeEdges.filter(
    (e) => e.mode !== "two-way" || !touchedTwoWayEdges.has(e.id)
  );
  const inDeg = new Map<string, number>();
  const outgoing = new Map<string, DataFlowV2Edge[]>();
  const incoming = new Map<string, DataFlowV2Edge[]>();
  for (const n of nodes) inDeg.set(n.id, 0);
  for (const e of directedEdges) {
    inDeg.set(e.to_id, (inDeg.get(e.to_id) ?? 0) + 1);
    if (!outgoing.has(e.from_id)) outgoing.set(e.from_id, []);
    outgoing.get(e.from_id)!.push(e);
    if (!incoming.has(e.to_id)) incoming.set(e.to_id, []);
    incoming.get(e.to_id)!.push(e);
  }
  const topoQ: string[] = [];
  for (const n of nodes) {
    if ((inDeg.get(n.id) ?? 0) === 0) topoQ.push(n.id);
  }
  const evaluationOrder: string[] = [];
  while (topoQ.length > 0) {
    const u = topoQ.shift()!;
    evaluationOrder.push(u);
    for (const e of outgoing.get(u) ?? []) {
      const next = (inDeg.get(e.to_id) ?? 0) - 1;
      inDeg.set(e.to_id, Math.max(0, next));
      if (next === 0) topoQ.push(e.to_id);
    }
  }
  const visitedSet = new Set(evaluationOrder);
  const cycleNodeIds = nodes.filter((n) => !visitedSet.has(n.id)).map((n) => n.id);
  if (cycleNodeIds.length > 0) {
    diagnostics.push({
      code: "CYCLE_DETECTED",
      message: `Circular dependency detected involving: ${cycleNodeIds.join(" -> ")}`,
      tip: "Pause or remove one edge in the cycle so values can converge cleanly.",
      node_id: cycleNodeIds[0] ?? null,
      edge_id: null,
    });
  }

  for (const id of evaluationOrder) {
    const node = byId.get(id);
    if (!node) continue;
    const inEdges = incoming.get(id) ?? [];
    const hasFormula = typeof node.expr === "string" && node.expr.trim().length > 0;
    if ((changedSet.has(id) && !hasFormula) || (updatesById.has(id) && !hasFormula)) continue;
    if (inEdges.length === 0 && !hasFormula) continue;

    const parentVals: number[] = [];
    const ctx: Record<string, number> = { ...liveVars };
    for (const e of inEdges) {
      const pv = liveValues.get(e.from_id);
      if (pv === undefined) continue;
      parentVals.push(pv);
      const ev = e.variable_name?.trim();
      if (ev) ctx[ev] = pv;
      const pn = byId.get(e.from_id)?.variable_name?.trim();
      if (pn) ctx[pn] = pv;
    }
    const sum = parentVals.reduce((a, b) => a + b, 0);
    const count = parentVals.length;
    const avg = count > 0 ? sum / count : 0;
    const first = parentVals[0] ?? node.value;
    if (count > 0) {
      ctx.input = first;
      ctx.sum = sum;
      ctx.avg = avg;
      ctx.count = count;
      ctx.first = first;
    }

    if (node.locked && (count > 0 || hasFormula)) {
      diagnostics.push({
        code: "TARGET_LOCKED",
        message: `Cannot overwrite locked node '${id}'`,
        tip: "Unlock this card or pause the incoming binding to allow updates.",
        node_id: id,
        edge_id: inEdges[0]?.id ?? null,
      });
      continue;
    }

    let nextVal: number | null = null;
    let errDiag: DataFlowV2Diagnostic | null = null;
    if (hasFormula || node.kind === "calculator") {
      const template = node.expr?.trim() || "sum";
      const res = evaluateFormulaFallback(template, ctx);
      if (res.ok) {
        nextVal = res.value;
      } else {
        errDiag = {
          code: res.error_code ?? "FORMULA_SYNTAX",
          message: res.error_message ?? "Formula evaluation failed",
          tip: res.tip ?? "Check syntax and referenced variables.",
          node_id: id,
          edge_id: null,
        };
        diagnostics.push(errDiag);
      }
    } else if (node.kind === "counter" && count > 0) {
      nextVal = Math.round(sum);
    } else if (count > 0) {
      nextVal = sum;
    }

    if (nextVal !== null) {
      liveValues.set(id, nextVal);
      const vn = node.variable_name?.trim();
      if (vn) {
        liveVars[vn] = nextVal;
        variableUpdates[vn] = nextVal;
      }
      for (const oe of outgoing.get(id) ?? []) {
        const ev = oe.variable_name?.trim();
        if (ev) {
          liveVars[ev] = nextVal;
          variableUpdates[ev] = nextVal;
        }
      }
      updatesById.set(id, {
        id,
        value: nextVal,
        formatted: formatNumberFallback(nextVal),
        source_count: count,
        error: null,
      });
    } else if (errDiag) {
      const prev = liveValues.get(id) ?? node.value;
      updatesById.set(id, {
        id,
        value: prev,
        formatted: formatNumberFallback(prev),
        source_count: count,
        error: errDiag,
      });
    }
  }

  return {
    updates: Array.from(updatesById.values()).sort((a, b) => a.id.localeCompare(b.id)),
    variable_updates: variableUpdates,
    diagnostics,
    cycle_node_ids: cycleNodeIds,
    evaluation_order: evaluationOrder,
  };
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
      case "evaluateFormulaWithVars":
        result =
          typeof core.evaluate_formula_with_vars === "function"
            ? core.evaluate_formula_with_vars(req.expr, req.vars)
            : evaluateFormulaFallback(req.expr, req.vars);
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
      case "propagateDataFlowV2":
        result =
          typeof core.propagate_data_flow_v2 === "function"
            ? core.propagate_data_flow_v2(req.nodes, req.edges, req.vars, req.changedNodeIds)
            : propagateDataFlowV2Fallback(req.nodes, req.edges, req.vars, req.changedNodeIds);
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
