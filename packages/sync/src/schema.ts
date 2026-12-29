export const CRDT_SCHEMA_VERSION = 3;

export type CompanySegment =
  | "sales"
  | "engineering"
  | "product_ops"
  | "agencies"
  | "regulated_enterprise";

export type CueTriggerType = "keyword" | "time" | "both";

export type CueVisibility = "team" | "private";

export type CueAction =
  | "switch_card"
  | "queue_up_next"
  | "highlight_node"
  | "show_private_note";

export interface CallCueRule {
  id: string;
  label: string;
  targetNodeId: string;
  visibility: CueVisibility;
  triggerType: CueTriggerType;
  action?: CueAction;
  phrases: string[];
  synonyms: string[];
  triggerAtSec: number | null;
  priority: number;
  cooldownMs: number;
  autoSwitch: boolean;
  enabled: boolean;
  privateNotes?: string;
  createdBy: string;
  updatedAt: number;
}

export interface CueQueueItem {
  ruleId: string;
  targetNodeId: string;
  label: string;
  reason: string;
  score: number;
  matchedPhrase?: string;
  triggeredAtMs: number;
}

export interface CueRuleStoreAdapter {
  list(roomId: string, userId: string): Promise<CallCueRule[]>;
  upsert(roomId: string, userId: string, rule: CallCueRule): Promise<void>;
  remove(roomId: string, userId: string, ruleId: string): Promise<void>;
  clear(roomId: string, userId: string): Promise<void>;
}

const VALID_CUE_VISIBILITIES: ReadonlySet<string> = new Set<CueVisibility>(["team", "private"]);
const VALID_CUE_TRIGGERS: ReadonlySet<string> = new Set<CueTriggerType>(["keyword", "time", "both"]);
const VALID_CUE_ACTIONS: ReadonlySet<string> = new Set<CueAction>([
  "switch_card",
  "queue_up_next",
  "highlight_node",
  "show_private_note",
]);

function normalizePhraseList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

/**
 * Validates and normalizes an untrusted or LLM-generated `CallCueRule`.
 * Clamps priority to [-100, 100], cooldownMs >= 500, and rejects missing targetNodeId.
 */
export function validateCueRule(raw: unknown): CallCueRule | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const targetNodeId = typeof obj.targetNodeId === "string" ? obj.targetNodeId.trim() : "";
  if (!targetNodeId) return null;

  const id =
    typeof obj.id === "string" && obj.id.trim().length > 0
      ? obj.id.trim()
      : `cue-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const label =
    typeof obj.label === "string" && obj.label.trim().length > 0
      ? obj.label.trim().slice(0, 120)
      : "Cue Rule";
  const visibility: CueVisibility =
    typeof obj.visibility === "string" && VALID_CUE_VISIBILITIES.has(obj.visibility)
      ? (obj.visibility as CueVisibility)
      : "team";
  const triggerType: CueTriggerType =
    typeof obj.triggerType === "string" && VALID_CUE_TRIGGERS.has(obj.triggerType)
      ? (obj.triggerType as CueTriggerType)
      : "keyword";
  const action: CueAction | undefined =
    typeof obj.action === "string" && VALID_CUE_ACTIONS.has(obj.action)
      ? (obj.action as CueAction)
      : undefined;

  const phrases = normalizePhraseList(obj.phrases);
  const synonyms = normalizePhraseList(obj.synonyms);

  let triggerAtSec: number | null = null;
  if (typeof obj.triggerAtSec === "number" && Number.isFinite(obj.triggerAtSec)) {
    triggerAtSec = Math.max(0, Math.floor(obj.triggerAtSec));
  }

  const rawPriority = typeof obj.priority === "number" && Number.isFinite(obj.priority) ? obj.priority : 0;
  const priority = Math.max(-100, Math.min(100, Math.round(rawPriority)));

  const rawCooldown =
    typeof obj.cooldownMs === "number" && Number.isFinite(obj.cooldownMs) ? obj.cooldownMs : 5000;
  const cooldownMs = Math.max(500, Math.round(rawCooldown));

  const autoSwitch = typeof obj.autoSwitch === "boolean" ? obj.autoSwitch : true;
  const enabled = typeof obj.enabled === "boolean" ? obj.enabled : true;
  const createdBy =
    typeof obj.createdBy === "string" && obj.createdBy.trim().length > 0
      ? obj.createdBy.trim()
      : "local";
  const updatedAt =
    typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now();

  const rule: CallCueRule = {
    id,
    label,
    targetNodeId,
    visibility,
    triggerType,
    phrases,
    synonyms,
    triggerAtSec,
    priority,
    cooldownMs,
    autoSwitch,
    enabled,
    createdBy,
    updatedAt,
  };
  if (action !== undefined) {
    rule.action = action;
  }
  if (typeof obj.privateNotes === "string" && obj.privateNotes.length > 0) {
    rule.privateNotes = obj.privateNotes;
  }
  return rule;
}

export type NodeType =
  | "sticky"
  | "markdown"
  | "checklist"
  | "miniapp"
  | "pdf"
  | "video"
  | "code"
  | "kanban"
  | "frame"
  | "image"
  | "gantt"
  | "table"
  | "chart"
  | "mindmap"
  | "decision";

export type AnchorSide = "auto" | "top" | "right" | "bottom" | "left";

export type TaskPriority = "low" | "med" | "high";

export type ArrowHeadStyle = "end" | "both" | "none";

export type EdgeAnimationStyle = "none" | "flow" | "pulse" | "spark";

export type MiniAppKind = "calculator" | "timer" | "workflow" | "converter" | "counter" | "slider";

export type TransferMode = "one-way" | "two-way";

export type TransferPayloadKind =
  | "number"
  | "variable"
  | "text"
  | "task"
  | "task-list"
  | "row"
  | "branch"
  | "option"
  | "json"
  | "whole-card";

export type TransferErrorCode =
  | "TYPE_MISMATCH"
  | "NO_NUMERIC_VALUE"
  | "UNKNOWN_VARIABLE"
  | "FORMULA_SYNTAX"
  | "DIV_BY_ZERO"
  | "CYCLE_DETECTED"
  | "TARGET_LOCKED"
  | "MISSING_ITEM";

export interface TransferErrorDiagnostic {
  code: TransferErrorCode;
  message: string;
  tip: string;
  suggestedAction?: string;
}

export interface DataSelector {
  kind: TransferPayloadKind;
  itemId?: string;
  field?: string;
  columnId?: string;
  rowId?: string;
  variableName?: string;
  label?: string;
}

export interface LinkedItemRef {
  bindingId: string;
  edgeId: string;
  peerNodeId: string;
  peerItemId?: string;
  mode: TransferMode;
  variableName?: string;
}

export interface EdgeTransferBinding {
  id: string;
  sourceSelector: DataSelector;
  targetSelector: DataSelector;
  payloadKind: TransferPayloadKind;
  mode: TransferMode;
  variableName?: string;
  paused?: boolean;
  lastSyncedAt: number;
  lastWriterNodeId?: string;
  error?: TransferErrorDiagnostic;
}

export interface BoardVariable {
  name: string;
  value: number;
  unit?: string;
  sourceNodeId: string;
  sourceSelector: DataSelector;
  updatedAt: number;
}

export interface SliderParam {
  id: string;
  name: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  kind?: "slider" | "toggle";
}

export interface NodeComment {
  id: string;
  author: string;
  text: string;
  createdAt: number;
  resolved?: boolean;
  parentId?: string;
  authorUserId?: string;
  mentions?: string[];
  updatedAt?: number;
}

export interface CommentThread {
  root: NodeComment;
  replies: NodeComment[];
}

/**
 * Extracts unique `@mention` handles from comment text (excluding email addresses).
 */
export function extractMentions(text: string): string[] {
  if (!text) return [];
  const matches = text.matchAll(/(^|[^\w@])@([a-zA-Z0-9][a-zA-Z0-9._-]*)/g);
  const seen = new Set<string>();
  const mentions: string[] = [];
  for (const match of matches) {
    const raw = match[2];
    if (!raw) continue;
    const cleaned = raw.replace(/[.,;:!?)]+$/, "");
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      mentions.push(cleaned);
    }
  }
  return mentions;
}

/**
 * Groups flat `NodeComment[]` into top-level thread roots and chronologically sorted replies.
 * Replies referencing another reply are attached under the thread's top-level ancestor.
 */
export function groupCommentThreads(comments: NodeComment[]): CommentThread[] {
  const byId = new Map<string, NodeComment>();
  for (const c of comments) {
    byId.set(c.id, c);
  }

  const resolveRootId = (comment: NodeComment): string => {
    const visited = new Set<string>([comment.id]);
    let current = comment;
    while (current.parentId && byId.has(current.parentId) && !visited.has(current.parentId)) {
      visited.add(current.parentId);
      current = byId.get(current.parentId)!;
    }
    return current.id;
  };

  const roots: NodeComment[] = [];
  const repliesByRoot = new Map<string, NodeComment[]>();

  for (const comment of comments) {
    if (!comment.parentId || !byId.has(comment.parentId)) {
      roots.push(comment);
      if (!repliesByRoot.has(comment.id)) {
        repliesByRoot.set(comment.id, []);
      }
      continue;
    }
    const rootId = resolveRootId(comment);
    if (rootId === comment.id) {
      roots.push(comment);
      if (!repliesByRoot.has(comment.id)) {
        repliesByRoot.set(comment.id, []);
      }
    } else {
      const list = repliesByRoot.get(rootId) ?? [];
      list.push(comment);
      repliesByRoot.set(rootId, list);
    }
  }

  roots.sort((a, b) => a.createdAt - b.createdAt);
  return roots.map((root) => {
    const replies = repliesByRoot.get(root.id) ?? [];
    replies.sort((a, b) => a.createdAt - b.createdAt);
    return { root, replies };
  });
}

export interface BaseNode {
  id: string;
  type: NodeType;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  title: string;
  color: string;
  tags: string[];
  locked?: boolean;
  collapsed?: boolean;
  comments?: NodeComment[];
  createdAt: number;
  updatedAt: number;
}

export interface StickyNodeData extends BaseNode {
  type: "sticky";
  text: string;
  fontSize?: "sm" | "md" | "lg";
}

export interface MarkdownNodeData extends BaseNode {
  type: "markdown";
  markdown: string;
}

export interface SubTaskItem {
  id: string;
  text: string;
  done: boolean;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
  priority?: TaskPriority;
  notes?: string;
  dueDate?: string;
  assignee?: string;
  subtasks?: SubTaskItem[];
  tags?: string[];
  linkedRef?: LinkedItemRef;
}

export interface ChecklistNodeData extends BaseNode {
  type: "checklist";
  items: ChecklistItem[];
}

export interface WorkflowStep {
  id: string;
  label: string;
  kind: "trigger" | "action" | "condition" | "notify";
  detail: string;
  enabled: boolean;
}

export interface MiniAppNodeData extends BaseNode {
  type: "miniapp";
  appKind: MiniAppKind;
  /** Persistent CRDT-synced mini-app state (calculator history, workflow steps, counter, etc.) */
  state: Record<string, unknown>;
}

export interface PdfNodeData extends BaseNode {
  type: "pdf";
  /** Content-addressed SHA-256 hash stored outside the CRDT in BlobStore */
  blobHash: string;
  fileName: string;
  pageCount: number;
  currentPage: number;
  /** Extracted plain text used for offline semantic search */
  extractedText: string;
}

export interface VideoBookmark {
  id: string;
  timeSeconds: number;
  label: string;
}

export interface VideoNodeData extends BaseNode {
  type: "video";
  blobHash?: string;
  srcUrl?: string;
  fileName: string;
  bookmarks: VideoBookmark[];
}

export interface CodeCellNodeData extends BaseNode {
  type: "code";
  language: "javascript" | "typescript" | "json" | "python";
  code: string;
  lastOutput: string;
}

export interface KanbanCard {
  id: string;
  title: string;
  tag?: string;
  tags?: string[];
  done?: boolean;
  priority?: TaskPriority;
  notes?: string;
  dueDate?: string;
  assignee?: string;
  subtasks?: SubTaskItem[];
  linkedRef?: LinkedItemRef;
}

export interface KanbanColumn {
  id: string;
  title: string;
  cards: KanbanCard[];
}

export interface KanbanNodeData extends BaseNode {
  type: "kanban";
  columns: KanbanColumn[];
}

export interface FrameNodeData extends BaseNode {
  type: "frame";
  order: number;
  aspectRatio: "16:9" | "4:3" | "free";
}

export interface ImageCommentMarker {
  id: string;
  /** Normalized 0–1 coordinates inside the image container. */
  xPct: number;
  yPct: number;
  text: string;
  author?: string;
}

export interface ImageNodeData extends BaseNode {
  type: "image";
  src: string;
  blobHash?: string;
  fileName?: string;
  caption?: string;
  naturalWidth?: number;
  naturalHeight?: number;
  markers?: ImageCommentMarker[];
}

export interface GanttTaskItem {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  progress: number;
  color?: string;
  assignee?: string;
  milestone?: boolean;
  dependsOn?: string[];
  linkedRef?: LinkedItemRef;
}

export interface GanttNodeData extends BaseNode {
  type: "gantt";
  tasks: GanttTaskItem[];
  zoomScale: "day" | "week" | "month";
  showDependencies?: boolean;
}

export type TableColumnKind =
  | "text"
  | "number"
  | "currency"
  | "status"
  | "date"
  | "checkbox"
  | "formula";

export type TableSummaryKind = "none" | "sum" | "avg" | "count";

export interface TableColumn {
  id: string;
  name: string;
  kind: TableColumnKind;
  formula?: string;
  currencySymbol?: string;
  summary?: TableSummaryKind;
}

export interface TableRow {
  id: string;
  cells: Record<string, string | number | boolean>;
  linkedRef?: LinkedItemRef;
}

export interface TableNodeData extends BaseNode {
  type: "table";
  columns: TableColumn[];
  rows: TableRow[];
}

export type ChartKind = "bar" | "line" | "donut" | "kpi" | "progress";

export interface ChartSeriesPoint {
  id: string;
  label: string;
  value: number;
  color?: string;
  variableName?: string;
}

export interface ChartNodeData extends BaseNode {
  type: "chart";
  chartKind: ChartKind;
  series: ChartSeriesPoint[];
  unit?: string;
  targetValue?: number;
  subtitle?: string;
}

export interface MindMapBranch {
  id: string;
  parentId: string | null;
  text: string;
  color?: string;
  collapsed?: boolean;
  linkedRef?: LinkedItemRef;
}

export interface MindMapNodeData extends BaseNode {
  type: "mindmap";
  layout: "radial" | "right" | "outline";
  branches: MindMapBranch[];
}

export type DecisionStatus = "draft" | "review" | "approved" | "rejected";

export interface DecisionOption {
  id: string;
  title: string;
  pros: string[];
  cons: string[];
  score?: number;
}

export interface DecisionApprovalStamp {
  approvedBy: string;
  approvedAt: number;
  hash: string;
}

export interface DecisionNodeData extends BaseNode {
  type: "decision";
  status: DecisionStatus;
  owner: string;
  summary: string;
  options: DecisionOption[];
  chosenOptionId?: string;
  stamp?: DecisionApprovalStamp;
}

export type CanvasNode =
  | StickyNodeData
  | MarkdownNodeData
  | ChecklistNodeData
  | MiniAppNodeData
  | PdfNodeData
  | VideoNodeData
  | CodeCellNodeData
  | KanbanNodeData
  | FrameNodeData
  | ImageNodeData
  | GanttNodeData
  | TableNodeData
  | ChartNodeData
  | MindMapNodeData
  | DecisionNodeData;

export interface CanvasEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  fromSide: AnchorSide;
  toSide: AnchorSide;
  label: string;
  color: string;
  dashed: boolean;
  style: "orthogonal" | "curved" | "straight";
  arrowHead?: ArrowHeadStyle;
  strokeWidth?: number;
  animated?: boolean;
  animationStyle?: EdgeAnimationStyle;
  bindings?: EdgeTransferBinding[];
}

export interface InkPoint {
  x: number;
  y: number;
  pressure: number;
}

export interface CanvasStroke {
  id: string;
  color: string;
  width: number;
  opacity: number;
  points: InkPoint[];
  zIndex: number;
  createdAt: number;
}

export interface PeerAwarenessState {
  clientId: number;
  user: {
    id: string;
    name: string;
    color: string;
  };
  cursor: { x: number; y: number } | null;
  selectedNodeIds: string[];
  viewport?: { x: number; y: number; zoom: number };
}

export interface BoardSnapshot {
  roomId: string;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  strokes: CanvasStroke[];
  variables?: Record<string, BoardVariable>;
}

/**
 * Defensively normalizes any CanvasNode (including legacy IndexedDB records or
 * external JSON imports) so required arrays/objects/strings are never undefined.
 */
export function normalizeNode(raw: CanvasNode): CanvasNode {
  const base = {
    ...raw,
    title: typeof raw.title === "string" ? raw.title : "",
    color: typeof raw.color === "string" ? raw.color : "#111827",
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    zIndex: typeof raw.zIndex === "number" ? raw.zIndex : 1,
    createdAt: typeof raw.createdAt === "number" ? raw.createdAt : Date.now(),
    updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : Date.now(),
  };

  switch (raw.type) {
    case "sticky":
      return { ...base, type: "sticky", text: typeof raw.text === "string" ? raw.text : "" };
    case "markdown":
      return { ...base, type: "markdown", markdown: typeof raw.markdown === "string" ? raw.markdown : "" };
    case "checklist":
      return {
        ...base,
        type: "checklist",
        items: Array.isArray(raw.items) ? raw.items : [],
      };
    case "miniapp": {
      const legacy = raw as unknown as Record<string, unknown>;
      const existingState =
        raw.state && typeof raw.state === "object" && !Array.isArray(raw.state)
          ? { ...raw.state }
          : {};
      // Auto-migrate legacy flat fields from older IndexedDB boards if present
      if (!Array.isArray(existingState.steps) && Array.isArray(legacy.workflowSteps)) {
        existingState.steps = (legacy.workflowSteps as Record<string, unknown>[]).map((s, idx) => ({
          id: typeof s.id === "string" ? s.id : `step-${idx}`,
          label: typeof s.label === "string" ? s.label : "Step",
          kind:
            s.kind === "trigger" || s.kind === "action" || s.kind === "condition" || s.kind === "notify"
              ? s.kind
              : idx === 0
                ? "trigger"
                : "action",
          detail: typeof s.detail === "string" ? s.detail : "",
          enabled: typeof s.enabled === "boolean" ? s.enabled : true,
        }));
      }
      if (existingState.result === undefined && typeof legacy.calcDisplay === "string") {
        existingState.result = legacy.calcDisplay;
      }
      if (!Array.isArray(existingState.history) && Array.isArray(legacy.calcHistory)) {
        existingState.history = legacy.calcHistory;
      }
      if (existingState.durationSec === undefined && typeof legacy.timerSeconds === "number") {
        existingState.durationSec = legacy.timerSeconds;
      }
      if (existingState.count === undefined && typeof legacy.counterValue === "number") {
        existingState.count = legacy.counterValue;
      }
      if (existingState.target === undefined && typeof legacy.counterTarget === "number") {
        existingState.target = legacy.counterTarget;
      }
      if (existingState.value === undefined && legacy.converterValue !== undefined) {
        existingState.value = String(legacy.converterValue);
      }
      return {
        ...base,
        type: "miniapp",
        appKind: raw.appKind ?? "workflow",
        state: existingState,
      };
    }
    case "pdf":
      return {
        ...base,
        type: "pdf",
        blobHash: typeof raw.blobHash === "string" ? raw.blobHash : "",
        fileName: typeof raw.fileName === "string" ? raw.fileName : "Document.pdf",
        pageCount: typeof raw.pageCount === "number" ? raw.pageCount : 1,
        currentPage: typeof raw.currentPage === "number" ? raw.currentPage : 1,
        extractedText: typeof raw.extractedText === "string" ? raw.extractedText : "",
      };
    case "video":
      return {
        ...base,
        type: "video",
        fileName: typeof raw.fileName === "string" ? raw.fileName : "Video",
        bookmarks: Array.isArray(raw.bookmarks) ? raw.bookmarks : [],
      };
    case "code":
      return {
        ...base,
        type: "code",
        language: raw.language ?? "javascript",
        code: typeof raw.code === "string" ? raw.code : "",
        lastOutput: typeof raw.lastOutput === "string" ? raw.lastOutput : "",
      };
    case "kanban":
      return {
        ...base,
        type: "kanban",
        columns: Array.isArray(raw.columns)
          ? raw.columns.map((c) => ({
              ...c,
              title: typeof c.title === "string" ? c.title : "",
              cards: Array.isArray(c.cards) ? c.cards : [],
            }))
          : [],
      };
    case "frame":
      return {
        ...base,
        type: "frame",
        order: typeof raw.order === "number" ? raw.order : 0,
        aspectRatio: raw.aspectRatio ?? "16:9",
      };
    case "image":
      return {
        ...base,
        type: "image",
        src: typeof raw.src === "string" ? raw.src : "",
        ...(typeof raw.blobHash === "string" ? { blobHash: raw.blobHash } : {}),
        ...(typeof raw.fileName === "string" ? { fileName: raw.fileName } : {}),
        ...(typeof raw.caption === "string" ? { caption: raw.caption } : {}),
        ...(typeof raw.naturalWidth === "number" ? { naturalWidth: raw.naturalWidth } : {}),
        ...(typeof raw.naturalHeight === "number" ? { naturalHeight: raw.naturalHeight } : {}),
        markers: Array.isArray(raw.markers) ? raw.markers : [],
      };
    case "gantt": {
      const zoomScale =
        raw.zoomScale === "day" || raw.zoomScale === "week" || raw.zoomScale === "month"
          ? raw.zoomScale
          : "week";
      return {
        ...base,
        type: "gantt",
        tasks: Array.isArray(raw.tasks)
          ? raw.tasks.map((t) => ({
              ...t,
              id: typeof t.id === "string" ? t.id : "",
              title: typeof t.title === "string" ? t.title : "",
              startDate: typeof t.startDate === "string" ? t.startDate : "",
              endDate: typeof t.endDate === "string" ? t.endDate : "",
              progress:
                typeof t.progress === "number" && Number.isFinite(t.progress)
                  ? Math.max(0, Math.min(100, t.progress))
                  : 0,
            }))
          : [],
        zoomScale,
        ...(typeof raw.showDependencies === "boolean"
          ? { showDependencies: raw.showDependencies }
          : {}),
      };
    }
    case "table":
      return {
        ...base,
        type: "table",
        columns: Array.isArray(raw.columns)
          ? raw.columns.map((c) => ({
              ...c,
              id: typeof c.id === "string" ? c.id : "",
              name: typeof c.name === "string" ? c.name : "",
              kind: c.kind ?? "text",
            }))
          : [],
        rows: Array.isArray(raw.rows)
          ? raw.rows.map((r) => ({
              ...r,
              id: typeof r.id === "string" ? r.id : "",
              cells:
                r.cells && typeof r.cells === "object" && !Array.isArray(r.cells)
                  ? { ...r.cells }
                  : {},
            }))
          : [],
      };
    case "chart": {
      const chartKind =
        raw.chartKind === "bar" ||
        raw.chartKind === "line" ||
        raw.chartKind === "donut" ||
        raw.chartKind === "kpi" ||
        raw.chartKind === "progress"
          ? raw.chartKind
          : "bar";
      return {
        ...base,
        type: "chart",
        chartKind,
        series: Array.isArray(raw.series)
          ? raw.series.map((s) => ({
              ...s,
              id: typeof s.id === "string" ? s.id : "",
              label: typeof s.label === "string" ? s.label : "",
              value: typeof s.value === "number" && Number.isFinite(s.value) ? s.value : 0,
            }))
          : [],
        ...(typeof raw.unit === "string" ? { unit: raw.unit } : {}),
        ...(typeof raw.targetValue === "number" && Number.isFinite(raw.targetValue)
          ? { targetValue: raw.targetValue }
          : {}),
        ...(typeof raw.subtitle === "string" ? { subtitle: raw.subtitle } : {}),
      };
    }
    case "mindmap": {
      const layout =
        raw.layout === "radial" || raw.layout === "right" || raw.layout === "outline"
          ? raw.layout
          : "radial";
      return {
        ...base,
        type: "mindmap",
        layout,
        branches: Array.isArray(raw.branches)
          ? raw.branches.map((b) => ({
              ...b,
              id: typeof b.id === "string" ? b.id : "",
              parentId: typeof b.parentId === "string" ? b.parentId : null,
              text: typeof b.text === "string" ? b.text : "",
            }))
          : [],
      };
    }
    case "decision": {
      const status =
        raw.status === "draft" ||
        raw.status === "review" ||
        raw.status === "approved" ||
        raw.status === "rejected"
          ? raw.status
          : "draft";
      return {
        ...base,
        type: "decision",
        status,
        owner: typeof raw.owner === "string" ? raw.owner : "",
        summary: typeof raw.summary === "string" ? raw.summary : "",
        options: Array.isArray(raw.options)
          ? raw.options.map((o) => ({
              ...o,
              id: typeof o.id === "string" ? o.id : "",
              title: typeof o.title === "string" ? o.title : "",
              pros: Array.isArray(o.pros) ? o.pros : [],
              cons: Array.isArray(o.cons) ? o.cons : [],
              ...(typeof o.score === "number" && Number.isFinite(o.score)
                ? { score: o.score }
                : {}),
            }))
          : [],
        ...(typeof raw.chosenOptionId === "string" ? { chosenOptionId: raw.chosenOptionId } : {}),
        ...(raw.stamp && typeof raw.stamp === "object" ? { stamp: { ...raw.stamp } } : {}),
      };
    }
  }
}

export function extractNodeSearchText(node: CanvasNode): string {
  switch (node.type) {
    case "sticky":
      return node.text ?? "";
    case "markdown":
      return node.markdown ?? "";
    case "checklist":
      return (node.items ?? [])
        .map((item) => {
          const subs = (item.subtasks ?? []).map((s) => s.text ?? "").join(" ");
          return `${item.done ? "done" : "todo"} ${item.priority ?? ""} ${item.text ?? ""} ${item.notes ?? ""} ${item.assignee ?? ""} ${subs}`;
        })
        .join(" ");
    case "miniapp": {
      const serialized = JSON.stringify(node.state ?? {}) ?? "{}";
      return `${node.appKind ?? "miniapp"} ${serialized.slice(0, 600)}`;
    }
    case "pdf":
      return `${node.fileName ?? ""} ${node.extractedText ?? ""}`;
    case "video":
      return `${node.fileName ?? ""} ${(node.bookmarks ?? []).map((b) => b.label ?? "").join(" ")}`;
    case "code":
      return `${node.language ?? ""} ${node.code ?? ""} ${node.lastOutput ?? ""}`;
    case "kanban":
      return (node.columns ?? [])
        .map(
          (c) =>
            `${c.title ?? ""} ${(c.cards ?? [])
              .map((card) => `${card.title ?? ""} ${card.tag ?? ""} ${card.notes ?? ""} ${card.assignee ?? ""}`)
              .join(" ")}`
        )
        .join(" ");
    case "frame":
      return `Presentation Frame ${(node.order ?? 0) + 1} ${node.title ?? ""}`;
    case "image":
      return `${node.fileName ?? ""} ${node.caption ?? ""} ${(node.markers ?? []).map((m) => m.text ?? "").join(" ")}`;
    case "gantt":
      return (node.tasks ?? [])
        .map((t) => `${t.title ?? ""} ${t.assignee ?? ""} ${t.startDate ?? ""} ${t.endDate ?? ""}`)
        .join(" ");
    case "table": {
      const colNames = (node.columns ?? []).map((c) => c.name ?? "").join(" ");
      const rowText = (node.rows ?? [])
        .map((r) => Object.values(r.cells ?? {}).map(String).join(" "))
        .join(" ");
      return `${colNames} ${rowText}`;
    }
    case "chart":
      return `${node.chartKind ?? ""} ${node.subtitle ?? ""} ${(node.series ?? [])
        .map((s) => `${s.label ?? ""} ${s.variableName ?? ""}`)
        .join(" ")}`;
    case "mindmap":
      return (node.branches ?? []).map((b) => b.text ?? "").join(" ");
    case "decision":
      return `${node.status ?? ""} ${node.owner ?? ""} ${node.summary ?? ""} ${(node.options ?? [])
        .map((o) => `${o.title ?? ""} ${(o.pros ?? []).join(" ")} ${(o.cons ?? []).join(" ")}`)
        .join(" ")}`;
  }
}
