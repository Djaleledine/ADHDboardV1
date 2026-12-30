import * as Y from "yjs";
import {
  CRDT_SCHEMA_VERSION,
  normalizeNode,
  validateCueRule,
  type BoardSnapshot,
  type BoardVariable,
  type CallCueRule,
  type CanvasEdge,
  type CanvasNode,
  type CanvasStroke,
  type ChartSeriesPoint,
  type ChecklistItem,
  type DecisionOption,
  type GanttTaskItem,
  type ImageCommentMarker,
  type KanbanCard,
  type KanbanColumn,
  type MindMapBranch,
  type NodeComment,
  type NodeType,
  type TableColumn,
  type TableRow,
  type VideoBookmark,
} from "./schema.js";

export type ChangeListener = (snapshot: BoardSnapshot, origin: unknown) => void;

export interface BoardDelta {
  upsertedIds: string[];
  removedIds: string[];
  geometryChangedIds: string[];
  edgesChanged: boolean;
  strokesChanged: boolean;
  cueRulesChanged: boolean;
  variablesChanged: boolean;
  origin: unknown;
}

export type DeltaListener = (delta: BoardDelta) => void;

export type CueRulesListener = (rules: CallCueRule[]) => void;

export type NodeTextField = "title" | "text" | "markdown" | "code";

const GEOMETRY_KEYS: ReadonlySet<string> = new Set([
  "x",
  "y",
  "width",
  "height",
  "zIndex",
]);

const TEXT_FIELDS_BY_TYPE: Record<NodeType, readonly NodeTextField[]> = {
  sticky: ["title", "text"],
  markdown: ["title", "markdown"],
  checklist: ["title"],
  miniapp: ["title"],
  pdf: ["title"],
  video: ["title"],
  code: ["title", "code"],
  kanban: ["title"],
  frame: ["title"],
  image: ["title"],
  gantt: ["title"],
  table: ["title"],
  chart: ["title"],
  mindmap: ["title"],
  decision: ["title"],
};

const ALL_TEXT_FIELDS: ReadonlySet<string> = new Set([
  "title",
  "text",
  "markdown",
  "code",
]);

function cloneValue<T>(value: T): T {
  if (value === undefined || value === null || typeof value !== "object") {
    return value;
  }
  if (typeof globalThis.structuredClone === "function") {
    return globalThis.structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Computes the single contiguous edit span transforming `prev` into `next`
 * so collaborative `Y.Text` updates emit minimal CRDT operations.
 */
export function computeMinimalTextDiff(
  prev: string,
  next: string
): { index: number; deleteCount: number; insertText: string } {
  if (prev === next) {
    return { index: 0, deleteCount: 0, insertText: "" };
  }
  let start = 0;
  const minLen = Math.min(prev.length, next.length);
  while (start < minLen && prev.charCodeAt(start) === next.charCodeAt(start)) {
    start += 1;
  }
  let prevEnd = prev.length;
  let nextEnd = next.length;
  while (
    prevEnd > start &&
    nextEnd > start &&
    prev.charCodeAt(prevEnd - 1) === next.charCodeAt(nextEnd - 1)
  ) {
    prevEnd -= 1;
    nextEnd -= 1;
  }
  return {
    index: start,
    deleteCount: prevEnd - start,
    insertText: next.slice(start, nextEnd),
  };
}

function applyTextDiff(yText: Y.Text, nextValue: string): void {
  const prevValue = yText.toString();
  if (prevValue === nextValue) return;
  const { index, deleteCount, insertText } = computeMinimalTextDiff(prevValue, nextValue);
  if (deleteCount > 0) {
    yText.delete(index, deleteCount);
  }
  if (insertText.length > 0) {
    yText.insert(index, insertText);
  }
}

function setScalarOrDelete(map: Y.Map<unknown>, key: string, value: unknown): void {
  if (value === undefined) {
    map.delete(key);
  } else {
    map.set(key, cloneValue(value));
  }
}

function recordToYMap(record: Record<string, unknown>, target?: Y.Map<unknown>): Y.Map<unknown> {
  const yMap = target ?? new Y.Map<unknown>();
  const nextKeys = new Set(Object.keys(record));
  for (const existingKey of Array.from(yMap.keys())) {
    if (!nextKeys.has(existingKey)) {
      yMap.delete(existingKey);
    }
  }
  for (const [key, val] of Object.entries(record)) {
    setScalarOrDelete(yMap, key, val);
  }
  return yMap;
}

function yMapToPlainObject(value: unknown): Record<string, unknown> {
  if (value instanceof Y.Map) {
    const out: Record<string, unknown> = {};
    value.forEach((v, k) => {
      if (v instanceof Y.Text) {
        out[k] = v.toString();
      } else if (v instanceof Y.Array) {
        out[k] = v.toArray().map((entry) =>
          entry instanceof Y.Map ? yMapToPlainObject(entry) : cloneValue(entry)
        );
      } else if (v instanceof Y.Map) {
        out[k] = yMapToPlainObject(v);
      } else {
        out[k] = cloneValue(v);
      }
    });
    return out;
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return cloneValue(value as Record<string, unknown>);
  }
  return {};
}

function syncKeyedYMapArray(
  yArray: Y.Array<Y.Map<unknown>>,
  items: readonly Record<string, unknown>[]
): void {
  // Fast path: identical ID order — patch maps in place without moving array slots
  if (yArray.length === items.length) {
    let sameOrder = true;
    for (let i = 0; i < items.length; i += 1) {
      const existing = yArray.get(i);
      const nextId = items[i]?.id;
      if (!(existing instanceof Y.Map) || typeof nextId !== "string" || existing.get("id") !== nextId) {
        sameOrder = false;
        break;
      }
    }
    if (sameOrder) {
      for (let i = 0; i < items.length; i += 1) {
        recordToYMap(items[i]!, yArray.get(i));
      }
      return;
    }
  }

  if (yArray.length > 0) {
    yArray.delete(0, yArray.length);
  }
  if (items.length > 0) {
    yArray.push(items.map((item) => recordToYMap(item)));
  }
}

function columnToYMap(col: KanbanColumn): Y.Map<unknown> {
  const colMap = new Y.Map<unknown>();
  colMap.set("id", col.id);
  colMap.set("title", col.title);
  const cardsArr = new Y.Array<Y.Map<unknown>>();
  const cards = Array.isArray(col.cards) ? col.cards : [];
  if (cards.length > 0) {
    cardsArr.push(cards.map((card) => recordToYMap(card as unknown as Record<string, unknown>)));
  }
  colMap.set("cards", cardsArr);
  return colMap;
}

function syncKanbanColumnsArray(
  yArray: Y.Array<Y.Map<unknown>>,
  columns: readonly KanbanColumn[]
): void {
  if (yArray.length === columns.length) {
    let sameOrder = true;
    for (let i = 0; i < columns.length; i += 1) {
      const existing = yArray.get(i);
      if (!(existing instanceof Y.Map) || existing.get("id") !== columns[i]?.id) {
        sameOrder = false;
        break;
      }
    }
    if (sameOrder) {
      for (let i = 0; i < columns.length; i += 1) {
        const col = columns[i]!;
        const colMap = yArray.get(i);
        colMap.set("id", col.id);
        colMap.set("title", col.title);
        const existingCards = colMap.get("cards");
        if (existingCards instanceof Y.Array) {
          syncKeyedYMapArray(
            existingCards as Y.Array<Y.Map<unknown>>,
            (col.cards ?? []) as unknown as Record<string, unknown>[]
          );
        } else {
          const cardsArr = new Y.Array<Y.Map<unknown>>();
          const cards = Array.isArray(col.cards) ? col.cards : [];
          if (cards.length > 0) {
            cardsArr.push(
              cards.map((card) => recordToYMap(card as unknown as Record<string, unknown>))
            );
          }
          colMap.set("cards", cardsArr);
        }
      }
      return;
    }
  }

  if (yArray.length > 0) {
    yArray.delete(0, yArray.length);
  }
  if (columns.length > 0) {
    yArray.push(columns.map((col) => columnToYMap(col)));
  }
}

function ensureYText(nodeMap: Y.Map<unknown>, field: NodeTextField, initialValue: string): void {
  const existing = nodeMap.get(field);
  if (existing instanceof Y.Text) {
    applyTextDiff(existing, initialValue);
  } else {
    nodeMap.set(field, new Y.Text(initialValue));
  }
}

function ensureCommentsArray(
  nodeMap: Y.Map<unknown>,
  comments: readonly NodeComment[] | undefined
): void {
  if (comments === undefined) {
    nodeMap.delete("comments");
    return;
  }
  const existing = nodeMap.get("comments");
  if (existing instanceof Y.Array) {
    syncKeyedYMapArray(
      existing as Y.Array<Y.Map<unknown>>,
      comments as unknown as Record<string, unknown>[]
    );
  } else {
    const arr = new Y.Array<Y.Map<unknown>>();
    if (comments.length > 0) {
      arr.push(comments.map((c) => recordToYMap(c as unknown as Record<string, unknown>)));
    }
    nodeMap.set("comments", arr);
  }
}

function ensureKeyedYMapArray(
  nodeMap: Y.Map<unknown>,
  key: string,
  items: readonly Record<string, unknown>[]
): void {
  const existing = nodeMap.get(key);
  if (existing instanceof Y.Array) {
    syncKeyedYMapArray(existing as Y.Array<Y.Map<unknown>>, items);
  } else {
    const arr = new Y.Array<Y.Map<unknown>>();
    if (items.length > 0) {
      arr.push(items.map((item) => recordToYMap(item)));
    }
    nodeMap.set(key, arr);
  }
}

function populateNodeYMap(nodeMap: Y.Map<unknown>, node: CanvasNode): void {
  const normalized = normalizeNode(node);

  // Common scalars
  nodeMap.set("id", normalized.id);
  nodeMap.set("type", normalized.type);
  nodeMap.set("x", normalized.x);
  nodeMap.set("y", normalized.y);
  nodeMap.set("width", normalized.width);
  nodeMap.set("height", normalized.height);
  nodeMap.set("zIndex", normalized.zIndex);
  nodeMap.set("color", normalized.color);
  nodeMap.set("tags", cloneValue(normalized.tags));
  setScalarOrDelete(nodeMap, "locked", normalized.locked);
  setScalarOrDelete(nodeMap, "collapsed", normalized.collapsed);
  nodeMap.set("createdAt", normalized.createdAt);
  nodeMap.set("updatedAt", normalized.updatedAt);

  // Common nested CRDT fields
  ensureYText(nodeMap, "title", normalized.title);
  if (normalized.comments !== undefined) {
    ensureCommentsArray(nodeMap, normalized.comments);
  } else {
    nodeMap.delete("comments");
  }

  switch (normalized.type) {
    case "sticky":
      ensureYText(nodeMap, "text", normalized.text);
      setScalarOrDelete(nodeMap, "fontSize", normalized.fontSize);
      break;
    case "markdown":
      ensureYText(nodeMap, "markdown", normalized.markdown);
      break;
    case "checklist":
      ensureKeyedYMapArray(
        nodeMap,
        "items",
        normalized.items as unknown as Record<string, unknown>[]
      );
      break;
    case "miniapp":
      nodeMap.set("appKind", normalized.appKind);
      nodeMap.set("state", cloneValue(normalized.state ?? {}));
      break;
    case "pdf":
      nodeMap.set("blobHash", normalized.blobHash);
      nodeMap.set("fileName", normalized.fileName);
      nodeMap.set("pageCount", normalized.pageCount);
      nodeMap.set("currentPage", normalized.currentPage);
      nodeMap.set("extractedText", normalized.extractedText);
      break;
    case "video":
      setScalarOrDelete(nodeMap, "blobHash", normalized.blobHash);
      setScalarOrDelete(nodeMap, "srcUrl", normalized.srcUrl);
      nodeMap.set("fileName", normalized.fileName);
      ensureKeyedYMapArray(
        nodeMap,
        "bookmarks",
        normalized.bookmarks as unknown as Record<string, unknown>[]
      );
      break;
    case "code":
      nodeMap.set("language", normalized.language);
      ensureYText(nodeMap, "code", normalized.code);
      nodeMap.set("lastOutput", normalized.lastOutput);
      break;
    case "kanban": {
      const existing = nodeMap.get("columns");
      if (existing instanceof Y.Array) {
        syncKanbanColumnsArray(existing as Y.Array<Y.Map<unknown>>, normalized.columns);
      } else {
        const arr = new Y.Array<Y.Map<unknown>>();
        if (normalized.columns.length > 0) {
          arr.push(normalized.columns.map((col) => columnToYMap(col)));
        }
        nodeMap.set("columns", arr);
      }
      break;
    }
    case "frame":
      nodeMap.set("order", normalized.order);
      nodeMap.set("aspectRatio", normalized.aspectRatio);
      break;
    case "image": {
      nodeMap.set("src", normalized.src);
      setScalarOrDelete(nodeMap, "blobHash", normalized.blobHash);
      setScalarOrDelete(nodeMap, "fileName", normalized.fileName);
      setScalarOrDelete(nodeMap, "caption", normalized.caption);
      setScalarOrDelete(nodeMap, "naturalWidth", normalized.naturalWidth);
      setScalarOrDelete(nodeMap, "naturalHeight", normalized.naturalHeight);
      const markers = Array.isArray(normalized.markers) ? normalized.markers : [];
      ensureKeyedYMapArray(
        nodeMap,
        "markers",
        markers as unknown as Record<string, unknown>[]
      );
      break;
    }
    case "gantt":
      ensureKeyedYMapArray(
        nodeMap,
        "tasks",
        normalized.tasks as unknown as Record<string, unknown>[]
      );
      nodeMap.set("zoomScale", normalized.zoomScale);
      setScalarOrDelete(nodeMap, "showDependencies", normalized.showDependencies);
      break;
    case "table":
      ensureKeyedYMapArray(
        nodeMap,
        "columns",
        normalized.columns as unknown as Record<string, unknown>[]
      );
      ensureKeyedYMapArray(
        nodeMap,
        "rows",
        normalized.rows as unknown as Record<string, unknown>[]
      );
      break;
    case "chart":
      nodeMap.set("chartKind", normalized.chartKind);
      ensureKeyedYMapArray(
        nodeMap,
        "series",
        normalized.series as unknown as Record<string, unknown>[]
      );
      setScalarOrDelete(nodeMap, "unit", normalized.unit);
      setScalarOrDelete(nodeMap, "targetValue", normalized.targetValue);
      setScalarOrDelete(nodeMap, "subtitle", normalized.subtitle);
      break;
    case "mindmap":
      nodeMap.set("layout", normalized.layout);
      ensureKeyedYMapArray(
        nodeMap,
        "branches",
        normalized.branches as unknown as Record<string, unknown>[]
      );
      break;
    case "decision":
      nodeMap.set("status", normalized.status);
      nodeMap.set("owner", normalized.owner);
      nodeMap.set("summary", normalized.summary);
      ensureKeyedYMapArray(
        nodeMap,
        "options",
        normalized.options as unknown as Record<string, unknown>[]
      );
      setScalarOrDelete(nodeMap, "chosenOptionId", normalized.chosenOptionId);
      setScalarOrDelete(nodeMap, "stamp", normalized.stamp);
      break;
  }
}

function readStringField(nodeMap: Y.Map<unknown>, key: string): string {
  const val = nodeMap.get(key);
  if (val instanceof Y.Text) return val.toString();
  return typeof val === "string" ? val : "";
}

function readArrayField<T>(val: unknown): T[] {
  if (val instanceof Y.Array) {
    return val.toArray().map((entry) =>
      entry instanceof Y.Map ? (yMapToPlainObject(entry) as T) : cloneValue(entry as T)
    );
  }
  if (Array.isArray(val)) {
    return cloneValue(val as T[]);
  }
  return [];
}

function yMapToNode(raw: unknown): CanvasNode | undefined {
  if (!raw) return undefined;
  if (!(raw instanceof Y.Map)) {
    if (typeof raw === "object" && !Array.isArray(raw)) {
      return normalizeNode(cloneValue(raw as CanvasNode));
    }
    return undefined;
  }
  const typeVal = raw.get("type");
  if (typeof typeVal !== "string") return undefined;

  const base: Record<string, unknown> = {
    id: raw.get("id"),
    type: typeVal,
    x: typeof raw.get("x") === "number" ? raw.get("x") : 0,
    y: typeof raw.get("y") === "number" ? raw.get("y") : 0,
    width: typeof raw.get("width") === "number" ? raw.get("width") : 240,
    height: typeof raw.get("height") === "number" ? raw.get("height") : 160,
    zIndex: typeof raw.get("zIndex") === "number" ? raw.get("zIndex") : 1,
    title: readStringField(raw, "title"),
    color: typeof raw.get("color") === "string" ? raw.get("color") : "#111827",
    tags: Array.isArray(raw.get("tags")) ? cloneValue(raw.get("tags") as string[]) : [],
    createdAt: typeof raw.get("createdAt") === "number" ? raw.get("createdAt") : Date.now(),
    updatedAt: typeof raw.get("updatedAt") === "number" ? raw.get("updatedAt") : Date.now(),
  };

  if (typeof raw.get("locked") === "boolean") base.locked = raw.get("locked");
  if (typeof raw.get("collapsed") === "boolean") base.collapsed = raw.get("collapsed");
  if (raw.has("comments")) {
    base.comments = readArrayField<NodeComment>(raw.get("comments"));
  }

  switch (typeVal as NodeType) {
    case "sticky":
      base.text = readStringField(raw, "text");
      if (raw.has("fontSize")) base.fontSize = raw.get("fontSize");
      break;
    case "markdown":
      base.markdown = readStringField(raw, "markdown");
      break;
    case "checklist":
      base.items = readArrayField<ChecklistItem>(raw.get("items"));
      break;
    case "miniapp":
      base.appKind = raw.get("appKind") ?? "calculator";
      base.state =
        raw.get("state") && typeof raw.get("state") === "object"
          ? cloneValue(raw.get("state") as Record<string, unknown>)
          : {};
      break;
    case "pdf":
      base.blobHash = typeof raw.get("blobHash") === "string" ? raw.get("blobHash") : "";
      base.fileName = typeof raw.get("fileName") === "string" ? raw.get("fileName") : "Document.pdf";
      base.pageCount = typeof raw.get("pageCount") === "number" ? raw.get("pageCount") : 1;
      base.currentPage = typeof raw.get("currentPage") === "number" ? raw.get("currentPage") : 1;
      base.extractedText =
        typeof raw.get("extractedText") === "string" ? raw.get("extractedText") : "";
      break;
    case "video":
      if (typeof raw.get("blobHash") === "string") base.blobHash = raw.get("blobHash");
      if (typeof raw.get("srcUrl") === "string") base.srcUrl = raw.get("srcUrl");
      base.fileName = typeof raw.get("fileName") === "string" ? raw.get("fileName") : "Video";
      base.bookmarks = readArrayField<VideoBookmark>(raw.get("bookmarks"));
      break;
    case "code":
      base.language = raw.get("language") ?? "javascript";
      base.code = readStringField(raw, "code");
      base.lastOutput = typeof raw.get("lastOutput") === "string" ? raw.get("lastOutput") : "";
      break;
    case "kanban": {
      const rawCols = raw.get("columns");
      if (rawCols instanceof Y.Array) {
        base.columns = rawCols.toArray().map((entry) => {
          if (entry instanceof Y.Map) {
            return {
              id: typeof entry.get("id") === "string" ? entry.get("id") : "",
              title: typeof entry.get("title") === "string" ? entry.get("title") : "",
              cards: readArrayField<KanbanCard>(entry.get("cards")),
            };
          }
          return cloneValue(entry as KanbanColumn);
        });
      } else if (Array.isArray(rawCols)) {
        base.columns = cloneValue(rawCols as KanbanColumn[]);
      } else {
        base.columns = [];
      }
      break;
    }
    case "frame":
      base.order = typeof raw.get("order") === "number" ? raw.get("order") : 0;
      base.aspectRatio = raw.get("aspectRatio") ?? "16:9";
      break;
    case "image":
      base.src = typeof raw.get("src") === "string" ? raw.get("src") : "";
      if (typeof raw.get("blobHash") === "string") base.blobHash = raw.get("blobHash");
      if (typeof raw.get("fileName") === "string") base.fileName = raw.get("fileName");
      if (typeof raw.get("caption") === "string") base.caption = raw.get("caption");
      if (typeof raw.get("naturalWidth") === "number") base.naturalWidth = raw.get("naturalWidth");
      if (typeof raw.get("naturalHeight") === "number") base.naturalHeight = raw.get("naturalHeight");
      base.markers = readArrayField<ImageCommentMarker>(raw.get("markers"));
      break;
    case "gantt":
      base.tasks = readArrayField<GanttTaskItem>(raw.get("tasks"));
      base.zoomScale = raw.get("zoomScale") ?? "week";
      if (typeof raw.get("showDependencies") === "boolean") {
        base.showDependencies = raw.get("showDependencies");
      }
      break;
    case "table":
      base.columns = readArrayField<TableColumn>(raw.get("columns"));
      base.rows = readArrayField<TableRow>(raw.get("rows"));
      break;
    case "chart":
      base.chartKind = raw.get("chartKind") ?? "bar";
      base.series = readArrayField<ChartSeriesPoint>(raw.get("series"));
      if (typeof raw.get("unit") === "string") base.unit = raw.get("unit");
      if (typeof raw.get("targetValue") === "number") base.targetValue = raw.get("targetValue");
      if (typeof raw.get("subtitle") === "string") base.subtitle = raw.get("subtitle");
      break;
    case "mindmap":
      base.layout = raw.get("layout") ?? "radial";
      base.branches = readArrayField<MindMapBranch>(raw.get("branches"));
      break;
    case "decision":
      base.status = raw.get("status") ?? "draft";
      base.owner = typeof raw.get("owner") === "string" ? raw.get("owner") : "";
      base.summary = typeof raw.get("summary") === "string" ? raw.get("summary") : "";
      base.options = readArrayField<DecisionOption>(raw.get("options"));
      if (typeof raw.get("chosenOptionId") === "string") {
        base.chosenOptionId = raw.get("chosenOptionId");
      }
      if (raw.get("stamp") && typeof raw.get("stamp") === "object") {
        base.stamp = yMapToPlainObject(raw.get("stamp"));
      }
      break;
    default:
      return undefined;
  }

  return normalizeNode(base as unknown as CanvasNode);
}

function cueRuleToYMap(rule: CallCueRule, target?: Y.Map<unknown>): Y.Map<unknown> {
  const map = target ?? new Y.Map<unknown>();
  map.set("id", rule.id);
  map.set("label", rule.label);
  map.set("targetNodeId", rule.targetNodeId);
  map.set("visibility", rule.visibility);
  map.set("triggerType", rule.triggerType);
  setScalarOrDelete(map, "action", rule.action);
  map.set("phrases", [...rule.phrases]);
  map.set("synonyms", [...rule.synonyms]);
  map.set("triggerAtSec", rule.triggerAtSec);
  map.set("priority", rule.priority);
  map.set("cooldownMs", rule.cooldownMs);
  map.set("autoSwitch", rule.autoSwitch);
  map.set("enabled", rule.enabled);
  map.set("createdBy", rule.createdBy);
  map.set("updatedAt", rule.updatedAt);
  // Never store privateNotes in a shared Yjs map
  map.delete("privateNotes");
  return map;
}

function yMapToCueRule(raw: unknown): CallCueRule | null {
  if (!(raw instanceof Y.Map)) {
    return validateCueRule(raw);
  }
  const obj = yMapToPlainObject(raw);
  const rule = validateCueRule(obj);
  if (!rule || rule.visibility === "private") return null;
  delete rule.privateNotes;
  return rule;
}

/**
 * Returns `true` if the given `Y.Doc` uses the legacy v1 flat `Y.Map<CanvasNode>` layout.
 */
export function isV1FlatDoc(doc: Y.Doc): boolean {
  const nodesMap = doc.getMap("nodes");
  let foundFlat = false;
  nodesMap.forEach((value) => {
    if (!(value instanceof Y.Map)) {
      foundFlat = true;
    }
  });
  return foundFlat;
}

/**
 * Converts a legacy flat v1 `Y.Doc` into a fresh nested CRDT v2 `Y.Doc`,
 * preserving all 9 node types, edges, strokes, and any existing cue rules.
 */
export function migrateV1DocToV2(v1Doc: Y.Doc): Y.Doc {
  const v2Doc = new Y.Doc();
  const metaMap = v2Doc.getMap<unknown>("meta");
  const nodesMap = v2Doc.getMap<Y.Map<unknown>>("nodes");
  const edgesMap = v2Doc.getMap<CanvasEdge>("edges");
  const strokesMap = v2Doc.getMap<CanvasStroke>("strokes");
  const cueRulesArray = v2Doc.getArray<Y.Map<unknown>>("cueRules");

  v2Doc.transact(() => {
    metaMap.set("schemaVersion", CRDT_SCHEMA_VERSION);

    const srcNodes = v1Doc.getMap("nodes");
    srcNodes.forEach((val, key) => {
      const node = yMapToNode(val);
      if (!node) return;
      const nodeMap = new Y.Map<unknown>();
      populateNodeYMap(nodeMap, node);
      nodesMap.set(key, nodeMap);
    });

    const srcEdges = v1Doc.getMap<CanvasEdge>("edges");
    srcEdges.forEach((edge, key) => {
      edgesMap.set(key, cloneValue(edge));
    });

    const srcStrokes = v1Doc.getMap<CanvasStroke>("strokes");
    srcStrokes.forEach((stroke, key) => {
      strokesMap.set(key, cloneValue(stroke));
    });

    const srcCueRules = v1Doc.getArray<unknown>("cueRules");
    const migratedRules: Y.Map<unknown>[] = [];
    for (let i = 0; i < srcCueRules.length; i += 1) {
      const parsed = yMapToCueRule(srcCueRules.get(i));
      if (parsed) {
        migratedRules.push(cueRuleToYMap(parsed));
      }
    }
    if (migratedRules.length > 0) {
      cueRulesArray.push(migratedRules);
    }
  }, "migration");

  return v2Doc;
}

/**
 * Nested Yjs CRDT v2 document managing nodes (nested Y.Map + Y.Text + Y.Array<Y.Map>),
 * connectors, freehand strokes, and team-shared call cue rules.
 */
export class VeloCanvasDoc {
  public readonly doc: Y.Doc;
  public readonly roomId: string;
  public readonly metaMap: Y.Map<unknown>;
  public readonly nodesMap: Y.Map<Y.Map<unknown>>;
  public readonly edgesMap: Y.Map<CanvasEdge>;
  public readonly strokesMap: Y.Map<CanvasStroke>;
  public readonly cueRulesArray: Y.Array<Y.Map<unknown>>;
  public readonly variablesMap: Y.Map<BoardVariable>;
  public readonly undoManager: Y.UndoManager;

  private listeners = new Set<ChangeListener>();
  private deltaListeners = new Set<DeltaListener>();
  private cueRuleListeners = new Set<CueRulesListener>();

  private pendingUpserted = new Set<string>();
  private pendingRemoved = new Set<string>();
  private pendingGeometry = new Set<string>();
  private pendingEdgesChanged = false;
  private pendingStrokesChanged = false;
  private pendingCueRulesChanged = false;
  private pendingVariablesChanged = false;

  private readonly onNodesDeep: (events: Y.YEvent<Y.AbstractType<unknown>>[]) => void;
  private readonly onEdgesDeep: () => void;
  private readonly onStrokesDeep: () => void;
  private readonly onCueRulesDeep: () => void;
  private readonly onVariablesDeep: () => void;
  private readonly onAfterTransaction: (tr: Y.Transaction) => void;

  constructor(roomId: string, existingDoc?: Y.Doc) {
    this.roomId = roomId;
    this.doc = existingDoc ?? new Y.Doc();
    this.metaMap = this.doc.getMap<unknown>("meta");
    this.nodesMap = this.doc.getMap<Y.Map<unknown>>("nodes");
    this.edgesMap = this.doc.getMap<CanvasEdge>("edges");
    this.strokesMap = this.doc.getMap<CanvasStroke>("strokes");
    this.cueRulesArray = this.doc.getArray<Y.Map<unknown>>("cueRules");
    this.variablesMap = this.doc.getMap<BoardVariable>("variables");

    if (!this.metaMap.has("schemaVersion") && !isV1FlatDoc(this.doc)) {
      this.doc.transact(() => {
        this.metaMap.set("schemaVersion", CRDT_SCHEMA_VERSION);
      }, "init");
    }

    this.undoManager = new Y.UndoManager(
      [this.nodesMap, this.edgesMap, this.strokesMap, this.cueRulesArray, this.variablesMap],
      {
        captureTimeout: 400,
        trackedOrigins: new Set(["local", "restore"]),
      }
    );

    this.onNodesDeep = (events) => {
      for (const event of events) {
        if (event.path.length === 0 && event instanceof Y.YMapEvent) {
          event.changes.keys.forEach((change, key) => {
            if (change.action === "delete") {
              this.pendingRemoved.add(key);
              this.pendingUpserted.delete(key);
              this.pendingGeometry.delete(key);
            } else {
              this.pendingUpserted.add(key);
              this.pendingGeometry.add(key);
              this.pendingRemoved.delete(key);
            }
          });
        } else if (event.path.length >= 1) {
          const nodeId = String(event.path[0]);
          if (this.pendingRemoved.has(nodeId)) continue;
          this.pendingUpserted.add(nodeId);
          if (event.path.length === 1 && event instanceof Y.YMapEvent) {
            event.changes.keys.forEach((_change, key) => {
              if (GEOMETRY_KEYS.has(key)) {
                this.pendingGeometry.add(nodeId);
              }
            });
          }
        }
      }
    };

    this.onEdgesDeep = () => {
      this.pendingEdgesChanged = true;
    };

    this.onStrokesDeep = () => {
      this.pendingStrokesChanged = true;
    };

    this.onCueRulesDeep = () => {
      this.pendingCueRulesChanged = true;
    };

    this.onVariablesDeep = () => {
      this.pendingVariablesChanged = true;
    };

    this.onAfterTransaction = (tr: Y.Transaction) => {
      const hasChanges =
        this.pendingUpserted.size > 0 ||
        this.pendingRemoved.size > 0 ||
        this.pendingGeometry.size > 0 ||
        this.pendingEdgesChanged ||
        this.pendingStrokesChanged ||
        this.pendingCueRulesChanged ||
        this.pendingVariablesChanged;

      if (!hasChanges) return;

      const delta: BoardDelta = {
        upsertedIds: Array.from(this.pendingUpserted),
        removedIds: Array.from(this.pendingRemoved),
        geometryChangedIds: Array.from(this.pendingGeometry),
        edgesChanged: this.pendingEdgesChanged,
        strokesChanged: this.pendingStrokesChanged,
        cueRulesChanged: this.pendingCueRulesChanged,
        variablesChanged: this.pendingVariablesChanged,
        origin: tr.origin,
      };

      // Reset accumulators before invoking listeners to stay safe on re-entrant writes
      this.pendingUpserted.clear();
      this.pendingRemoved.clear();
      this.pendingGeometry.clear();
      this.pendingEdgesChanged = false;
      this.pendingStrokesChanged = false;
      this.pendingCueRulesChanged = false;
      this.pendingVariablesChanged = false;

      if (this.deltaListeners.size > 0) {
        for (const listener of this.deltaListeners) {
          listener(delta);
        }
      }

      if (delta.cueRulesChanged && this.cueRuleListeners.size > 0) {
        const rules = this.getTeamCueRules();
        for (const listener of this.cueRuleListeners) {
          listener(rules);
        }
      }

      // Only materialize full BoardSnapshot if legacy subscribe() listeners are attached
      if (this.listeners.size > 0) {
        const snap = this.getSnapshot();
        for (const listener of this.listeners) {
          listener(snap, tr.origin);
        }
      }
    };

    this.nodesMap.observeDeep(this.onNodesDeep);
    this.edgesMap.observeDeep(this.onEdgesDeep);
    this.strokesMap.observeDeep(this.onStrokesDeep);
    this.cueRulesArray.observeDeep(this.onCueRulesDeep);
    this.variablesMap.observeDeep(this.onVariablesDeep);
    this.doc.on("afterTransaction", this.onAfterTransaction);
  }

  public subscribe(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public subscribeDelta(listener: DeltaListener): () => void {
    this.deltaListeners.add(listener);
    return () => {
      this.deltaListeners.delete(listener);
    };
  }

  public subscribeCueRules(listener: CueRulesListener): () => void {
    this.cueRuleListeners.add(listener);
    return () => {
      this.cueRuleListeners.delete(listener);
    };
  }

  public getNode(id: string): CanvasNode | undefined {
    return yMapToNode(this.nodesMap.get(id));
  }

  public getSnapshot(): BoardSnapshot {
    const nodes: CanvasNode[] = [];
    this.nodesMap.forEach((raw) => {
      const node = yMapToNode(raw);
      if (node) nodes.push(node);
    });
    nodes.sort((a, b) => a.zIndex - b.zIndex || a.createdAt - b.createdAt);

    const edges: CanvasEdge[] = [];
    this.edgesMap.forEach((e) => edges.push(cloneValue(e)));

    const strokes: CanvasStroke[] = [];
    this.strokesMap.forEach((s) => strokes.push(cloneValue(s)));
    strokes.sort((a, b) => a.zIndex - b.zIndex || a.createdAt - b.createdAt);

    const variables = this.getVariables();

    return { roomId: this.roomId, nodes, edges, strokes, variables };
  }

  public getVariables(): Record<string, BoardVariable> {
    const variables: Record<string, BoardVariable> = {};
    this.variablesMap.forEach((value, key) => {
      if (value && typeof value === "object") {
        variables[key] = cloneValue(value);
      }
    });
    return variables;
  }

  public setVariable(variable: BoardVariable, origin: string = "local"): void {
    const name = typeof variable.name === "string" ? variable.name.trim() : "";
    if (!name) return;
    this.doc.transact(() => {
      this.variablesMap.set(name, cloneValue({ ...variable, name }));
    }, origin);
  }

  public deleteVariable(name: string, origin: string = "local"): void {
    const key = name.trim();
    if (!key) return;
    this.doc.transact(() => {
      this.variablesMap.delete(key);
    }, origin);
  }

  public mutateNodeText(
    nodeId: string,
    field: NodeTextField,
    nextValue: string,
    origin: string = "local"
  ): void {
    const existing = this.nodesMap.get(nodeId);
    if (!(existing instanceof Y.Map)) return;
    this.doc.transact(() => {
      ensureYText(existing, field, nextValue);
      existing.set("updatedAt", Date.now());
    }, origin);
  }

  private applyPatchToExistingYMap(
    nodeMap: Y.Map<unknown>,
    patch: Record<string, unknown>,
    updatedAt: number
  ): void {
    const nodeType = nodeMap.get("type") as NodeType;
    for (const [key, value] of Object.entries(patch)) {
      if (key === "id" || key === "type") continue;
      if (key === "comments") {
        ensureCommentsArray(nodeMap, value as NodeComment[] | undefined);
        continue;
      }
      if (ALL_TEXT_FIELDS.has(key) && typeof value === "string") {
        ensureYText(nodeMap, key as NodeTextField, value);
        continue;
      }
      if (
        (key === "items" ||
          key === "bookmarks" ||
          key === "markers" ||
          key === "tasks" ||
          key === "rows" ||
          key === "series" ||
          key === "branches" ||
          key === "options") &&
        Array.isArray(value)
      ) {
        ensureKeyedYMapArray(nodeMap, key, value as Record<string, unknown>[]);
        continue;
      }
      if (key === "columns" && Array.isArray(value)) {
        if (nodeType === "table") {
          ensureKeyedYMapArray(nodeMap, "columns", value as Record<string, unknown>[]);
        } else {
          const existing = nodeMap.get("columns");
          if (existing instanceof Y.Array) {
            syncKanbanColumnsArray(existing as Y.Array<Y.Map<unknown>>, value as KanbanColumn[]);
          } else {
            const arr = new Y.Array<Y.Map<unknown>>();
            if (value.length > 0) {
              arr.push((value as KanbanColumn[]).map((col) => columnToYMap(col)));
            }
            nodeMap.set("columns", arr);
          }
        }
        continue;
      }
      setScalarOrDelete(nodeMap, key, value);
    }
    nodeMap.set("updatedAt", updatedAt);
  }

  public upsertNode(node: CanvasNode, origin: string = "local"): void {
    const normalized = normalizeNode({ ...node, updatedAt: Date.now() });
    this.doc.transact(() => {
      const existing = this.nodesMap.get(normalized.id);
      if (existing instanceof Y.Map && existing.get("type") === normalized.type) {
        this.applyPatchToExistingYMap(
          existing,
          normalized as unknown as Record<string, unknown>,
          normalized.updatedAt
        );
      } else {
        const nodeMap = new Y.Map<unknown>();
        populateNodeYMap(nodeMap, normalized);
        this.nodesMap.set(normalized.id, nodeMap);
      }
    }, origin);
  }

  public upsertNodesBatch(nodes: CanvasNode[], origin: string = "local"): void {
    const now = Date.now();
    this.doc.transact(() => {
      for (const node of nodes) {
        const normalized = normalizeNode({ ...node, updatedAt: now });
        const existing = this.nodesMap.get(normalized.id);
        if (existing instanceof Y.Map && existing.get("type") === normalized.type) {
          this.applyPatchToExistingYMap(
            existing,
            normalized as unknown as Record<string, unknown>,
            now
          );
        } else {
          const nodeMap = new Y.Map<unknown>();
          populateNodeYMap(nodeMap, normalized);
          this.nodesMap.set(normalized.id, nodeMap);
        }
      }
    }, origin);
  }

  public patchNode(id: string, patch: Partial<CanvasNode>, origin: string = "local"): void {
    const existing = this.nodesMap.get(id);
    if (!existing) return;
    if (!(existing instanceof Y.Map)) {
      const current = yMapToNode(existing);
      if (!current) return;
      this.upsertNode({ ...current, ...patch, id: current.id, type: current.type } as CanvasNode, origin);
      return;
    }

    const typeVal = existing.get("type") as NodeType;
    const allowedTextFields = TEXT_FIELDS_BY_TYPE[typeVal] ?? ["title"];
    const sanitized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(patch)) {
      if (key === "id" || key === "type") continue;
      if (ALL_TEXT_FIELDS.has(key) && !allowedTextFields.includes(key as NodeTextField)) {
        continue;
      }
      sanitized[key] = value;
    }

    const nextUpdatedAt =
      typeof patch.updatedAt === "number" ? patch.updatedAt : Date.now();

    this.doc.transact(() => {
      this.applyPatchToExistingYMap(existing, sanitized, nextUpdatedAt);
    }, origin);
  }

  public deleteNodes(ids: string[], origin: string = "local"): void {
    const idSet = new Set(ids);
    this.doc.transact(() => {
      for (const id of ids) {
        this.nodesMap.delete(id);
      }
      // Remove dangling edges connected to deleted nodes
      const edgesToDelete: string[] = [];
      this.edgesMap.forEach((edge, edgeId) => {
        if (idSet.has(edge.fromNodeId) || idSet.has(edge.toNodeId)) {
          edgesToDelete.push(edgeId);
        }
      });
      for (const edgeId of edgesToDelete) {
        this.edgesMap.delete(edgeId);
      }
    }, origin);
  }

  public upsertEdge(edge: CanvasEdge, origin: string = "local"): void {
    this.doc.transact(() => {
      this.edgesMap.set(edge.id, cloneValue(edge));
    }, origin);
  }

  public patchEdge(id: string, patch: Partial<CanvasEdge>, origin: string = "local"): void {
    const existing = this.edgesMap.get(id);
    if (!existing) return;
    const next: CanvasEdge = {
      ...cloneValue(existing),
      ...cloneValue(patch),
      id: existing.id,
    };
    this.doc.transact(() => {
      this.edgesMap.set(id, next);
    }, origin);
  }

  public deleteEdge(id: string, origin: string = "local"): void {
    this.doc.transact(() => {
      this.edgesMap.delete(id);
    }, origin);
  }

  public addStroke(stroke: CanvasStroke, origin: string = "local"): void {
    this.doc.transact(() => {
      this.strokesMap.set(stroke.id, cloneValue(stroke));
    }, origin);
  }

  public deleteStroke(id: string, origin: string = "local"): void {
    this.doc.transact(() => {
      this.strokesMap.delete(id);
    }, origin);
  }

  public getTeamCueRules(): CallCueRule[] {
    const byId = new Map<string, CallCueRule>();
    for (let i = 0; i < this.cueRulesArray.length; i += 1) {
      const rule = yMapToCueRule(this.cueRulesArray.get(i));
      if (!rule) continue;
      const existing = byId.get(rule.id);
      if (!existing || rule.updatedAt >= existing.updatedAt) {
        byId.set(rule.id, rule);
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => b.priority - a.priority || a.id.localeCompare(b.id)
    );
  }

  public upsertTeamCueRule(rule: CallCueRule, origin: string = "local"): void {
    if (rule.visibility === "private") {
      throw new Error("Private cue rules must not be stored in shared Yjs doc");
    }
    const sanitized = validateCueRule({ ...rule, visibility: "team" });
    if (!sanitized) {
      throw new Error("Invalid cue rule: targetNodeId is required");
    }
    delete sanitized.privateNotes;

    this.doc.transact(() => {
      for (let i = 0; i < this.cueRulesArray.length; i += 1) {
        const entry = this.cueRulesArray.get(i);
        if (entry instanceof Y.Map && entry.get("id") === sanitized.id) {
          cueRuleToYMap(sanitized, entry);
          return;
        }
      }
      this.cueRulesArray.push([cueRuleToYMap(sanitized)]);
    }, origin);
  }

  public deleteTeamCueRule(ruleId: string, origin: string = "local"): void {
    this.doc.transact(() => {
      for (let i = this.cueRulesArray.length - 1; i >= 0; i -= 1) {
        const entry = this.cueRulesArray.get(i);
        if (entry instanceof Y.Map && entry.get("id") === ruleId) {
          this.cueRulesArray.delete(i, 1);
        }
      }
    }, origin);
  }

  /**
   * Atomically replaces document contents with a binary Yjs snapshot.
   * Decodes into a temporary `Y.Doc` BEFORE mutating live state so corrupt bytes
   * throw cleanly without touching the live document. Tracked by `undoManager`
   * when `origin` is `"restore"` (default).
   */
  public replaceFromYjsSnapshot(snapshot: Uint8Array, origin: string = "restore"): void {
    if (!(snapshot instanceof Uint8Array) || snapshot.byteLength === 0) {
      throw new Error("Invalid Yjs snapshot: payload is empty");
    }

    let tempDoc = new Y.Doc();
    try {
      Y.applyUpdate(tempDoc, snapshot);
    } catch (err) {
      tempDoc.destroy();
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Invalid Yjs snapshot: ${message}`);
    }

    try {
      if (isV1FlatDoc(tempDoc)) {
        const migrated = migrateV1DocToV2(tempDoc);
        tempDoc.destroy();
        tempDoc = migrated;
      }

      const srcNodes = tempDoc.getMap("nodes");
      const srcEdges = tempDoc.getMap<CanvasEdge>("edges");
      const srcStrokes = tempDoc.getMap<CanvasStroke>("strokes");
      const srcCueRules = tempDoc.getArray<unknown>("cueRules");
      const srcVariables = tempDoc.getMap<BoardVariable>("variables");

      const nextNodes: Array<[string, CanvasNode]> = [];
      srcNodes.forEach((raw, key) => {
        const node = yMapToNode(raw);
        if (node) nextNodes.push([key, node]);
      });

      const nextEdges: Array<[string, CanvasEdge]> = [];
      srcEdges.forEach((edge, key) => {
        nextEdges.push([key, cloneValue(edge)]);
      });

      const nextStrokes: Array<[string, CanvasStroke]> = [];
      srcStrokes.forEach((stroke, key) => {
        nextStrokes.push([key, cloneValue(stroke)]);
      });

      const nextRules: CallCueRule[] = [];
      for (let i = 0; i < srcCueRules.length; i += 1) {
        const rule = yMapToCueRule(srcCueRules.get(i));
        if (rule) nextRules.push(rule);
      }

      const nextVariables: Array<[string, BoardVariable]> = [];
      srcVariables.forEach((variable, key) => {
        if (variable && typeof variable === "object") {
          nextVariables.push([key, cloneValue(variable)]);
        }
      });

      // Isolate restore as its own discrete UndoManager entry
      this.undoManager.stopCapturing();

      this.doc.transact(() => {
        for (const key of Array.from(this.nodesMap.keys())) {
          this.nodesMap.delete(key);
        }
        for (const key of Array.from(this.edgesMap.keys())) {
          this.edgesMap.delete(key);
        }
        for (const key of Array.from(this.strokesMap.keys())) {
          this.strokesMap.delete(key);
        }
        if (this.cueRulesArray.length > 0) {
          this.cueRulesArray.delete(0, this.cueRulesArray.length);
        }
        for (const key of Array.from(this.variablesMap.keys())) {
          this.variablesMap.delete(key);
        }

        for (const [key, node] of nextNodes) {
          const nodeMap = new Y.Map<unknown>();
          populateNodeYMap(nodeMap, node);
          this.nodesMap.set(key, nodeMap);
        }
        for (const [key, edge] of nextEdges) {
          this.edgesMap.set(key, edge);
        }
        for (const [key, stroke] of nextStrokes) {
          this.strokesMap.set(key, stroke);
        }
        if (nextRules.length > 0) {
          this.cueRulesArray.push(nextRules.map((rule) => cueRuleToYMap(rule)));
        }
        for (const [key, variable] of nextVariables) {
          this.variablesMap.set(key, variable);
        }
        this.metaMap.set("schemaVersion", CRDT_SCHEMA_VERSION);
      }, origin);
    } finally {
      tempDoc.destroy();
    }
  }

  public undo(): void {
    this.undoManager.undo();
  }

  public redo(): void {
    this.undoManager.redo();
  }

  public encodeStateAsUpdate(stateVector?: Uint8Array): Uint8Array {
    return Y.encodeStateAsUpdate(this.doc, stateVector);
  }

  public encodeStateVector(): Uint8Array {
    return Y.encodeStateVector(this.doc);
  }

  public applyUpdate(update: Uint8Array, origin: string = "remote"): void {
    Y.applyUpdate(this.doc, update, origin);
  }

  public destroy(): void {
    this.listeners.clear();
    this.deltaListeners.clear();
    this.cueRuleListeners.clear();
    this.nodesMap.unobserveDeep(this.onNodesDeep);
    this.edgesMap.unobserveDeep(this.onEdgesDeep);
    this.strokesMap.unobserveDeep(this.onStrokesDeep);
    this.cueRulesArray.unobserveDeep(this.onCueRulesDeep);
    this.variablesMap.unobserveDeep(this.onVariablesDeep);
    this.doc.off("afterTransaction", this.onAfterTransaction);
    this.undoManager.destroy();
    this.doc.destroy();
  }
}
