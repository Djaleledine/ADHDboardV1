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

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function normalizeColor(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-f]{3,8}$/i.test(trimmed)) return trimmed;
  return fallback;
}

/**
 * Imports `.excalidraw` or `.tldr` JSON files into sanitized VeloCanvas nodes and edges.
 * Safely skips deleted/malformed elements and strips any HTML/XSS payloads.
 */
export function importExcalidrawFile(rawJson: string | Record<string, unknown>): ImportResult {
  const warnings: string[] = [];
  let root: Record<string, unknown> | null = null;

  if (typeof rawJson === "string") {
    try {
      root = asRecord(JSON.parse(rawJson));
    } catch {
      return {
        source: "excalidraw",
        nodes: [],
        edges: [],
        warnings: ["Invalid Excalidraw JSON payload"],
        stats: { nodeCount: 0, edgeCount: 0, truncated: false },
      };
    }
  } else {
    root = asRecord(rawJson);
  }

  if (!root) {
    return {
      source: "excalidraw",
      nodes: [],
      edges: [],
      warnings: ["Excalidraw payload must be a JSON object"],
      stats: { nodeCount: 0, edgeCount: 0, truncated: false },
    };
  }

  const rawElements = Array.isArray(root.elements)
    ? root.elements
    : Array.isArray(root.records)
      ? root.records
      : [];

  const textByContainer = new Map<string, string>();
  for (const raw of rawElements) {
    const el = asRecord(raw);
    if (!el || el.isDeleted === true) continue;
    if (el.type === "text" && typeof el.containerId === "string" && el.containerId) {
      const cleaned = sanitizeImportedText(el.text ?? el.originalText ?? "", MAX_BODY_LENGTH);
      if (cleaned) {
        textByContainer.set(el.containerId, cleaned);
      }
    }
  }

  const now = Date.now();
  const nodes: ImportedNode[] = [];
  const edges: ImportedEdge[] = [];
  const idMap = new Map<string, string>();
  const arrowCandidates: Record<string, unknown>[] = [];
  let truncated = false;

  for (let i = 0; i < rawElements.length; i++) {
    const el = asRecord(rawElements[i]);
    if (!el || el.isDeleted === true) continue;

    const elType = typeof el.type === "string" ? el.type.toLowerCase() : "";
    const elId = typeof el.id === "string" ? el.id : `exc-${i + 1}`;

    if (elType === "arrow" || elType === "line") {
      arrowCandidates.push(el);
      continue;
    }

    // Standalone bound text is merged into its parent shape.
    if (elType === "text" && typeof el.containerId === "string" && el.containerId) {
      continue;
    }

    // Support basic tldraw `.tldr` record shape.
    if (elType === "shape" && el.typeName === "shape") {
      const props = asRecord(el.props);
      const shapeText = sanitizeImportedText(props?.text ?? "", MAX_BODY_LENGTH);
      if (nodes.length >= MAX_IMPORT_NODES) {
        truncated = true;
        break;
      }
      const nodeId = `exc-${elId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64)}`;
      idMap.set(elId, nodeId);
      nodes.push({
        id: nodeId,
        type: "sticky",
        x: finiteNumber(el.x, 80 + (i % 4) * 280),
        y: finiteNumber(el.y, 80 + Math.floor(i / 4) * 200),
        width: finiteNumber(props?.w, 240, 100, 3000),
        height: finiteNumber(props?.h, 160, 80, 2400),
        zIndex: nodes.length + 1,
        title: sanitizeImportedText(shapeText.split("\n")[0] || "Shape", MAX_TITLE_LENGTH),
        color: "#fef08a",
        text: shapeText,
        fontSize: "md",
        tags: ["imported", "excalidraw"],
        createdAt: now,
        updatedAt: now,
      });
      continue;
    }

    if (!["rectangle", "ellipse", "diamond", "text", "frame", "sticky"].includes(elType)) {
      continue;
    }

    if (nodes.length >= MAX_IMPORT_NODES) {
      truncated = true;
      break;
    }

    const nodeId = `exc-${elId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64)}`;
    idMap.set(elId, nodeId);

    const boundText = textByContainer.get(elId) ?? "";
    const directText = sanitizeImportedText(el.text ?? el.originalText ?? el.name ?? "", MAX_BODY_LENGTH);
    const body = boundText || directText;
    const title = sanitizeImportedText(
      (body.split("\n")[0] || elType || "Imported Item").slice(0, MAX_TITLE_LENGTH),
      MAX_TITLE_LENGTH
    );

    const x = finiteNumber(el.x, 80 + (i % 4) * 280);
    const y = finiteNumber(el.y, 80 + Math.floor(i / 4) * 200);
    const width = finiteNumber(el.width, elType === "frame" ? 960 : 240, 100, 4000);
    const height = finiteNumber(el.height, elType === "frame" ? 540 : 150, 72, 3000);
    const bg = normalizeColor(el.backgroundColor, "#fef08a");
    const color = bg === "transparent" ? "#bae6fd" : bg;

    if (elType === "frame") {
      nodes.push({
        id: nodeId,
        type: "frame",
        x,
        y,
        width,
        height,
        zIndex: nodes.length,
        title: title || `Frame ${nodes.length + 1}`,
        color: "#0f172a",
        tags: ["imported", "excalidraw"],
        order: nodes.filter((n) => n.type === "frame").length + 1,
        aspectRatio: "16:9",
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
        title,
        color,
        text: body,
        fontSize: "md",
        tags: ["imported", "excalidraw", elType],
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  for (let i = 0; i < arrowCandidates.length; i++) {
    if (edges.length >= MAX_IMPORT_EDGES) {
      truncated = true;
      break;
    }
    const arrow = arrowCandidates[i]!;
    const startBinding = asRecord(arrow.startBinding);
    const endBinding = asRecord(arrow.endBinding);
    const fromId = typeof startBinding?.elementId === "string" ? idMap.get(startBinding.elementId) : undefined;
    const toId = typeof endBinding?.elementId === "string" ? idMap.get(endBinding.elementId) : undefined;
    if (!fromId || !toId || fromId === toId) continue;

    const arrowId = typeof arrow.id === "string" ? arrow.id : String(i + 1);
    const label = sanitizeImportedText(textByContainer.get(arrowId) ?? arrow.text ?? "", MAX_TITLE_LENGTH);
    const strokeStyle = typeof arrow.strokeStyle === "string" ? arrow.strokeStyle : "solid";

    edges.push({
      id: `exc-edge-${i + 1}`,
      fromNodeId: fromId,
      toNodeId: toId,
      fromSide: "right",
      toSide: "left",
      label,
      color: normalizeColor(arrow.strokeColor, "#64748b"),
      dashed: strokeStyle === "dashed" || strokeStyle === "dotted",
      style: "curved",
    });
  }

  if (truncated) {
    warnings.push(`Import truncated to ${MAX_IMPORT_NODES} nodes / ${MAX_IMPORT_EDGES} edges.`);
  }

  return {
    source: "excalidraw",
    nodes,
    edges,
    warnings,
    stats: { nodeCount: nodes.length, edgeCount: edges.length, truncated },
  };
}
