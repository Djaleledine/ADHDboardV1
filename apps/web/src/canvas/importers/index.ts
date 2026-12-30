/**
 * Shared sanitization, bounds, layout helpers, and output types for VeloCanvas
 * board importers (Miro, Excalidraw, Mermaid, Markdown folders).
 *
 * Security guarantees:
 * - Strips `<script>`, `<iframe>`, `<style>`, `<svg>`, `<object>`, `<embed>` blocks,
 *   HTML tags, inline event-handler payloads, and `javascript:`/`vbscript:`/`data:text/html` URIs.
 * - Caps imported nodes (`MAX_IMPORT_NODES = 1000`) and edges (`MAX_IMPORT_EDGES = 2000`)
 *   to prevent DoS on low-memory devices.
 */

export const MAX_IMPORT_NODES = 1000;
export const MAX_IMPORT_EDGES = 2000;
export const MAX_TITLE_LENGTH = 160;
export const MAX_BODY_LENGTH = 4000;

export type ImportSource = "miro" | "excalidraw" | "mermaid" | "markdown-folder";

export type ImportedAnchorSide = "top" | "right" | "bottom" | "left";

export interface ImportedBaseNode {
  id: string;
  type: "sticky" | "markdown" | "frame";
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  title: string;
  color: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface ImportedStickyNode extends ImportedBaseNode {
  type: "sticky";
  text: string;
  fontSize?: "sm" | "md" | "lg";
}

export interface ImportedMarkdownNode extends ImportedBaseNode {
  type: "markdown";
  markdown: string;
}

export interface ImportedFrameNode extends ImportedBaseNode {
  type: "frame";
  order: number;
  aspectRatio: "16:9" | "4:3" | "free";
}

export type ImportedNode = ImportedStickyNode | ImportedMarkdownNode | ImportedFrameNode;

export interface ImportedEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  fromSide: ImportedAnchorSide;
  toSide: ImportedAnchorSide;
  label: string;
  color: string;
  dashed: boolean;
  style: "orthogonal" | "curved" | "straight";
}

export interface ImportResult {
  source: ImportSource;
  nodes: ImportedNode[];
  edges: ImportedEdge[];
  warnings: string[];
  stats: {
    nodeCount: number;
    edgeCount: number;
    truncated: boolean;
  };
}

const DANGEROUS_BLOCK_PATTERN =
  /<\s*(script|style|iframe|object|embed|svg|math|noscript)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const DANGEROUS_SELF_CLOSING_PATTERN =
  /<\s*(script|style|iframe|object|embed|svg|math|img|link|meta|base)[^>]*\/?>/gi;
const ANY_TAG_PATTERN = /<[^>]*>/g;
const DANGEROUS_SCHEME_PATTERN = /\b(?:javascript|vbscript)\s*:|\bdata\s*:\s*text\/html\b/gi;
const INLINE_HANDLER_PATTERN = /\bon[a-z]{2,24}\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;

function decodeBasicEntities(input: string): string {
  return input
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&");
}

/**
 * Removes HTML/XSS payloads and normalizes plain text safely for CRDT nodes.
 */
export function sanitizeImportedText(raw: unknown, maxLen: number = MAX_BODY_LENGTH): string {
  if (typeof raw !== "string") return "";
  let cleaned = raw;
  // Pass 1: decode common HTML entities so encoded `<script>` tags are caught too.
  cleaned = decodeBasicEntities(cleaned);
  // Pass 2: drop high-risk container blocks and tags entirely.
  cleaned = cleaned.replace(DANGEROUS_BLOCK_PATTERN, "");
  cleaned = cleaned.replace(DANGEROUS_SELF_CLOSING_PATTERN, "");
  cleaned = cleaned.replace(INLINE_HANDLER_PATTERN, "");
  cleaned = cleaned.replace(ANY_TAG_PATTERN, "");
  // Pass 3: scrub dangerous URI schemes and stray angle brackets that could re-form tags.
  cleaned = cleaned.replace(DANGEROUS_SCHEME_PATTERN, "");
  cleaned = cleaned.replace(/[<>]/g, "");
  cleaned = cleaned.replace(/\r\n/g, "\n").trim();
  if (cleaned.length > maxLen) {
    cleaned = cleaned.slice(0, maxLen).trimEnd();
  }
  return cleaned;
}

/**
 * Validates that an imported URL uses `http:` or `https:` without credentials.
 */
export function sanitizeImportedUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Safely coerces a finite coordinate/dimension, falling back to `fallback`.
 */
export function finiteNumber(raw: unknown, fallback: number, min = -100_000, max = 100_000): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Computes a deterministic layered layout for directed graph nodes.
 */
export function layoutDagNodes(
  nodeIds: readonly string[],
  edges: ReadonlyArray<{ fromNodeId: string; toNodeId: string }>,
  options: {
    startX?: number;
    startY?: number;
    colGap?: number;
    rowGap?: number;
    direction?: "LR" | "TD";
  } = {}
): Map<string, { x: number; y: number }> {
  const startX = options.startX ?? 80;
  const startY = options.startY ?? 80;
  const colGap = options.colGap ?? 320;
  const rowGap = options.rowGap ?? 200;
  const direction = options.direction ?? "LR";

  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  const depth = new Map<string, number>();

  for (const id of nodeIds) {
    inDegree.set(id, 0);
    adjacency.set(id, []);
    depth.set(id, 0);
  }

  for (const edge of edges) {
    if (!inDegree.has(edge.fromNodeId) || !inDegree.has(edge.toNodeId)) continue;
    if (edge.fromNodeId === edge.toNodeId) continue;
    const list = adjacency.get(edge.fromNodeId);
    if (list) list.push(edge.toNodeId);
    inDegree.set(edge.toNodeId, (inDegree.get(edge.toNodeId) ?? 0) + 1);
  }

  // Kahn topological BFS for acyclic layer assignment (cycles remain safe).
  const queue: string[] = [];
  for (const [id, deg] of inDegree) {
    if (deg === 0) queue.push(id);
  }

  const visited = new Set<string>();
  let head = 0;
  while (head < queue.length) {
    const current = queue[head]!;
    head += 1;
    visited.add(current);
    const currentDepth = depth.get(current) ?? 0;
    const neighbors = adjacency.get(current) ?? [];
    for (const next of neighbors) {
      const nextDepth = Math.max(depth.get(next) ?? 0, currentDepth + 1);
      depth.set(next, nextDepth);
      const remaining = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, remaining);
      if (remaining === 0) {
        queue.push(next);
      }
    }
  }

  // Assign deterministic fallback layers to any node inside a cycle.
  let fallbackIndex = 0;
  for (const id of nodeIds) {
    if (!visited.has(id)) {
      depth.set(id, Math.floor(fallbackIndex / 4));
      fallbackIndex += 1;
    }
  }

  const layers = new Map<number, string[]>();
  for (const id of nodeIds) {
    const d = depth.get(id) ?? 0;
    const list = layers.get(d) ?? [];
    list.push(id);
    layers.set(d, list);
  }

  const positions = new Map<string, { x: number; y: number }>();
  const sortedLayers = Array.from(layers.keys()).sort((a, b) => a - b);
  for (const layerIdx of sortedLayers) {
    const items = layers.get(layerIdx) ?? [];
    for (let i = 0; i < items.length; i++) {
      const id = items[i]!;
      const x = direction === "LR" ? startX + layerIdx * colGap : startX + i * colGap;
      const y = direction === "LR" ? startY + i * rowGap : startY + layerIdx * rowGap;
      positions.set(id, { x, y });
    }
  }
  return positions;
}

export { importMiroBoard } from "./miro";
export { importExcalidrawFile } from "./excalidraw";
export { importMermaidGraph } from "./mermaid";
export { importMarkdownFolder, type MarkdownFolderFile } from "./markdown-folder";
