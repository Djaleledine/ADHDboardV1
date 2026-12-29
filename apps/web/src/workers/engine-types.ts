export const RENDER_BUF_STRIDE = 8 as const;

export const NODE_TYPE_IDS: Readonly<Record<string, number>> = {
  sticky: 1,
  markdown: 2,
  checklist: 3,
  miniapp: 4,
  pdf: 5,
  video: 6,
  code: 7,
  kanban: 8,
  frame: 9,
  gantt: 10,
  table: 11,
  chart: 12,
  mindmap: 13,
  decision: 14,
};

/**
 * Packs a CSS `#rgb` / `#rrggbb` hex color string into a 24-bit integer `0x00RRGGBB`
 * that survives IEEE-754 `f32` storage in the stride-8 render buffer losslessly.
 */
export function packHexColorRgb(hex: string | undefined, fallback = 0x111827): number {
  if (!hex) return fallback;
  const cleaned = hex.trim().replace(/^#/, "");
  if (cleaned.length === 3 && /^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = cleaned[0]!;
    const g = cleaned[1]!;
    const b = cleaned[2]!;
    return parseInt(`${r}${r}${g}${g}${b}${b}`, 16) & 0x00ffffff;
  }
  if (cleaned.length >= 6 && /^[0-9a-fA-F]{6}/.test(cleaned)) {
    return parseInt(cleaned.slice(0, 6), 16) & 0x00ffffff;
  }
  return fallback;
}

export function unpackHexColorRgb(packed: number): string {
  const value = Math.max(0, Math.min(0x00ffffff, Math.round(packed))) & 0x00ffffff;
  return `#${value.toString(16).padStart(6, "0")}`;
}

export interface SpatialRect {
  id: string;
  min_x: number;
  min_y: number;
  max_x: number;
  max_y: number;
  z_index: number;
  node_type_id?: number;
  color_packed?: number;
}

export interface WorldBounds {
  min_x: number;
  min_y: number;
  max_x: number;
  max_y: number;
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

export interface SnapGuideOutput {
  axis: "x" | "y";
  pos: number;
  start: number;
  end: number;
}

export interface SnapGuidesOutput {
  snapped_x: number;
  snapped_y: number;
  guides: SnapGuideOutput[];
}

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

export interface SpatialDiffBatch {
  upserts: SpatialRect[];
  removes: string[];
}

export interface SpatialDiffSummary {
  upserted: number;
  removed: number;
  total_indexed: number;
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

export interface FormulaEvalResult {
  ok: boolean;
  value: number;
  formatted: string;
  error_code: string | null;
  error_message: string | null;
  tip: string | null;
  missing_vars: string[];
}

export interface DataFlowV2Node {
  id: string;
  kind: string;
  value: number;
  expr?: string | null;
  variable_name?: string | null;
  locked?: boolean;
}

export interface DataFlowV2Edge {
  id: string;
  from_id: string;
  to_id: string;
  mode: "one-way" | "two-way";
  variable_name?: string | null;
  paused?: boolean;
}

export interface DataFlowV2Diagnostic {
  code: string;
  message: string;
  tip: string;
  node_id: string | null;
  edge_id: string | null;
}

export interface DataFlowV2Update {
  id: string;
  value: number;
  formatted: string;
  source_count: number;
  error: DataFlowV2Diagnostic | null;
}

export interface DataFlowV2Result {
  updates: DataFlowV2Update[];
  variable_updates: Record<string, number>;
  diagnostics: DataFlowV2Diagnostic[];
  cycle_node_ids: string[];
  evaluation_order: string[];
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

export interface CameraState {
  /** World-space X coordinate at the top-left of the viewport */
  x: number;
  /** World-space Y coordinate at the top-left of the viewport */
  y: number;
  /** Zoom scale factor (1.0 = 100%) */
  zoom: number;
}

export interface CameraSpringResult {
  camera: CameraState;
  velocity: CameraState;
  settled: boolean;
}

export type CueTriggerType = "keyword" | "time" | "both";

export interface CueEngineRuleInput {
  id: string;
  target_node_id: string;
  label: string;
  trigger_type: CueTriggerType;
  phrases: string[];
  synonyms: string[];
  trigger_at_sec: number | null;
  priority: number;
  cooldown_ms: number;
  enabled: boolean;
}

export interface CueMatchResult {
  rule_id: string;
  target_node_id: string;
  label: string;
  reason: string;
  score: number;
  matched_phrase?: string | null;
  triggered_at_ms: number;
}
