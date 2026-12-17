export type NodeType =
  | "sticky"
  | "markdown"
  | "checklist"
  | "miniapp"
  | "pdf"
  | "video"
  | "code"
  | "kanban"
  | "frame";

export type AnchorSide = "auto" | "top" | "right" | "bottom" | "left";

export type TaskPriority = "low" | "med" | "high";

export type ArrowHeadStyle = "end" | "both" | "none";

export type EdgeAnimationStyle = "none" | "flow" | "pulse" | "spark";

export type MiniAppKind = "calculator" | "timer" | "workflow" | "converter" | "counter";

export interface NodeComment {
  id: string;
  author: string;
  text: string;
  createdAt: number;
  resolved?: boolean;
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

export type CanvasNode =
  | StickyNodeData
  | MarkdownNodeData
  | ChecklistNodeData
  | MiniAppNodeData
  | PdfNodeData
  | VideoNodeData
  | CodeCellNodeData
  | KanbanNodeData
  | FrameNodeData;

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
  }
}
