import {
  finiteNumber,
  MAX_BODY_LENGTH,
  MAX_IMPORT_EDGES,
  MAX_IMPORT_NODES,
  MAX_TITLE_LENGTH,
  sanitizeImportedText,
  type ImportedEdge,
  type ImportedNode,
  type ImportResult,
} from "./index";

const MIRO_COLOR_MAP: Record<string, string> = {
  light_yellow: "#fef08a",
  yellow: "#fde047",
  orange: "#fdba74",
  light_green: "#bbf7d0",
  green: "#86efac",
  dark_green: "#4ade80",
  cyan: "#a5f3fc",
  light_blue: "#bae6fd",
  blue: "#93c5fd",
  dark_blue: "#60a5fa",
  light_pink: "#fbcfe8",
  pink: "#f9a8d4",
  violet: "#ddd6fe",
  red: "#fca5a5",
  gray: "#e2e8f0",
  black: "#cbd5e1",
};

function resolveMiroColor(raw: unknown): string {
  if (typeof raw !== "string") return "#fef08a";
  const cleaned = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/i.test(cleaned)) return cleaned;
  return MIRO_COLOR_MAP[cleaned] ?? "#fef08a";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Imports a Miro REST API or `.rtb` JSON export into sanitized VeloCanvas nodes and edges.
 */
export function importMiroBoard(rawJson: string | Record<string, unknown>): ImportResult {
  const warnings: string[] = [];
  let root: Record<string, unknown> | null = null;

  if (typeof rawJson === "string") {
    try {
      root = asRecord(JSON.parse(rawJson));
    } catch {
      return {
        source: "miro",
        nodes: [],
        edges: [],
        warnings: ["Invalid Miro JSON payload"],
        stats: { nodeCount: 0, edgeCount: 0, truncated: false },
      };
    }
  } else {
    root = asRecord(rawJson);
  }

  if (!root) {
    return {
      source: "miro",
      nodes: [],
      edges: [],
      warnings: ["Miro payload must be a JSON object"],
      stats: { nodeCount: 0, edgeCount: 0, truncated: false },
    };
  }

  const rawItems = Array.isArray(root.data)
    ? root.data
    : Array.isArray(root.items)
      ? root.items
      : Array.isArray(root.widgets)
        ? root.widgets
        : [];
  const rawConnectors = Array.isArray(root.connectors) ? root.connectors : [];

  const now = Date.now();
  const nodes: ImportedNode[] = [];
  const edges: ImportedEdge[] = [];
  const idMap = new Map<string, string>();
  let truncated = false;

  for (let i = 0; i < rawItems.length; i++) {
    const item = asRecord(rawItems[i]);
    if (!item) continue;

    const itemType = typeof item.type === "string" ? item.type.toLowerCase() : "sticky_note";
    const sourceId = typeof item.id === "string" || typeof item.id === "number"
      ? String(item.id)
      : `miro-${i + 1}`;

    if (itemType === "connector" || itemType === "line") {
      rawConnectors.push(item);
      continue;
    }

    if (nodes.length >= MAX_IMPORT_NODES) {
      truncated = true;
      break;
    }

    const pos = asRecord(item.position);
    const geo = asRecord(item.geometry);
    const style = asRecord(item.style);
    const data = asRecord(item.data);

    const nodeId = `miro-${sourceId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64)}`;
    idMap.set(sourceId, nodeId);

    const width = finiteNumber(geo?.width ?? item.width, itemType === "frame" ? 960 : 260, 120, 4000);
    const height = finiteNumber(geo?.height ?? item.height, itemType === "frame" ? 540 : 180, 80, 3000);
    const x = finiteNumber(pos?.x ?? item.x, 100 + (i % 4) * 300) - width / 2;
    const y = finiteNumber(pos?.y ?? item.y, 100 + Math.floor(i / 4) * 240) - height / 2;

    const rawText = data?.content ?? data?.title ?? item.text ?? item.title ?? "";
    const text = sanitizeImportedText(rawText, MAX_BODY_LENGTH);
    const rawTitle = sanitizeImportedText(data?.title ?? item.title ?? text.split("\n")[0] ?? "Miro Note", MAX_TITLE_LENGTH);
    const color = resolveMiroColor(style?.fillColor ?? style?.backgroundColor ?? item.color);

    if (itemType === "frame") {
      nodes.push({
        id: nodeId,
        type: "frame",
        x,
        y,
        width,
        height,
        zIndex: nodes.length,
        title: rawTitle || `Frame ${nodes.length + 1}`,
        color: "#0f172a",
        tags: ["imported", "miro"],
        order: nodes.filter((n) => n.type === "frame").length + 1,
        aspectRatio: "16:9",
        createdAt: now,
        updatedAt: now,
      });
    } else if (itemType === "card" || itemType === "document") {
      nodes.push({
        id: nodeId,
        type: "markdown",
        x,
        y,
        width: Math.max(width, 280),
        height: Math.max(height, 180),
        zIndex: nodes.length + 10,
        title: rawTitle || "Miro Card",
        color: "#1e293b",
        markdown: text,
        tags: ["imported", "miro"],
        createdAt: now,
        updatedAt: now,
      });
    } else {
      nodes.push({
        id: nodeId,
        type: "sticky",
        x,
        y,
        width,
        height,
        zIndex: nodes.length + 10,
        title: rawTitle || "Sticky",
        color,
        text,
        fontSize: "md",
        tags: ["imported", "miro"],
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  for (let i = 0; i < rawConnectors.length; i++) {
    if (edges.length >= MAX_IMPORT_EDGES) {
      truncated = true;
      break;
    }
    const conn = asRecord(rawConnectors[i]);
    if (!conn) continue;

    const startObj = asRecord(conn.startItem);
    const endObj = asRecord(conn.endItem);
    const rawFrom = String(startObj?.id ?? conn.fromId ?? "");
    const rawTo = String(endObj?.id ?? conn.toId ?? "");
    const fromNodeId = idMap.get(rawFrom);
    const toNodeId = idMap.get(rawTo);
    if (!fromNodeId || !toNodeId || fromNodeId === toNodeId) continue;

    const captions = Array.isArray(conn.captions) ? conn.captions : [];
    const firstCaption = asRecord(captions[0]);
    const label = sanitizeImportedText(firstCaption?.content ?? conn.label ?? "", MAX_TITLE_LENGTH);
    const style = asRecord(conn.style);
    const strokeStyle = typeof style?.strokeStyle === "string" ? style.strokeStyle : "";

    edges.push({
      id: `miro-edge-${i + 1}`,
      fromNodeId,
      toNodeId,
      fromSide: "right",
      toSide: "left",
      label,
      color: "#64748b",
      dashed: strokeStyle === "dashed" || strokeStyle === "dotted",
      style: "curved",
    });
  }

  if (truncated) {
    warnings.push(`Import truncated to ${MAX_IMPORT_NODES} nodes / ${MAX_IMPORT_EDGES} edges.`);
  }

  return {
    source: "miro",
    nodes,
    edges,
    warnings,
    stats: { nodeCount: nodes.length, edgeCount: edges.length, truncated },
  };
}
