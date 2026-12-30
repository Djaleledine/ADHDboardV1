import {
  layoutDagNodes,
  MAX_BODY_LENGTH,
  MAX_IMPORT_EDGES,
  MAX_IMPORT_NODES,
  MAX_TITLE_LENGTH,
  sanitizeImportedText,
  type ImportedEdge,
  type ImportedNode,
  type ImportResult,
} from "./index";

export interface MarkdownFolderFile {
  path: string;
  content: string;
}

const WIKILINK_PATTERN = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g;

function normalizeNoteKey(name: string): string {
  return name
    .trim()
    .replace(/\.md$/i, "")
    .replace(/\\/g, "/")
    .split("/")
    .pop()!
    .toLowerCase();
}

function deriveTitle(path: string, content: string): string {
  const headingMatch = content.match(/^#\s+(.+)$/m);
  if (headingMatch?.[1]) {
    const cleaned = sanitizeImportedText(headingMatch[1], MAX_TITLE_LENGTH);
    if (cleaned) return cleaned;
  }
  const baseName = path.replace(/\\/g, "/").split("/").pop() ?? path;
  return sanitizeImportedText(baseName.replace(/\.md$/i, ""), MAX_TITLE_LENGTH) || "Note";
}

/**
 * Imports a collection of Notion/Obsidian Markdown files into linked VeloCanvas
 * markdown nodes, turning `[[wikilink]]` references into spatial edges.
 */
export function importMarkdownFolder(files: readonly MarkdownFolderFile[]): ImportResult {
  const warnings: string[] = [];
  if (!Array.isArray(files) || files.length === 0) {
    return {
      source: "markdown-folder",
      nodes: [],
      edges: [],
      warnings: ["No markdown files provided"],
      stats: { nodeCount: 0, edgeCount: 0, truncated: false },
    };
  }

  let truncated = false;
  const accepted = files.filter((f) => f && typeof f.path === "string" && /\.md$/i.test(f.path));
  const slice = accepted.slice(0, MAX_IMPORT_NODES);
  if (accepted.length > MAX_IMPORT_NODES) {
    truncated = true;
  }

  const keyToId = new Map<string, string>();
  const drafts: Array<{ id: string; title: string; markdown: string; links: string[] }> = [];

  for (let i = 0; i < slice.length; i++) {
    const file = slice[i]!;
    const rawContent = typeof file.content === "string" ? file.content : "";
    const safeMarkdown = sanitizeImportedText(rawContent, MAX_BODY_LENGTH);
    const title = deriveTitle(file.path, rawContent);
    const id = `md-${i + 1}`;
    const baseKey = normalizeNoteKey(file.path);
    const titleKey = normalizeNoteKey(title);

    keyToId.set(baseKey, id);
    if (titleKey) keyToId.set(titleKey, id);

    const links: string[] = [];
    let match: RegExpExecArray | null;
    WIKILINK_PATTERN.lastIndex = 0;
    while ((match = WIKILINK_PATTERN.exec(rawContent)) !== null) {
      const target = match[1]?.trim();
      if (target) links.push(normalizeNoteKey(target));
    }

    drafts.push({ id, title, markdown: safeMarkdown, links });
  }

  const edges: ImportedEdge[] = [];
  const seenEdge = new Set<string>();
  for (const draft of drafts) {
    for (const targetKey of draft.links) {
      const toNodeId = keyToId.get(targetKey);
      if (!toNodeId || toNodeId === draft.id) continue;
      const pairKey = `${draft.id}->${toNodeId}`;
      if (seenEdge.has(pairKey)) continue;
      if (edges.length >= MAX_IMPORT_EDGES) {
        truncated = true;
        break;
      }
      seenEdge.add(pairKey);
      edges.push({
        id: `md-edge-${edges.length + 1}`,
        fromNodeId: draft.id,
        toNodeId,
        fromSide: "right",
        toSide: "left",
        label: "links to",
        color: "#818cf8",
        dashed: false,
        style: "curved",
      });
    }
  }

  const positions = layoutDagNodes(
    drafts.map((d) => d.id),
    edges,
    { startX: 80, startY: 80, colGap: 360, rowGap: 260, direction: "LR" }
  );

  const now = Date.now();
  const nodes: ImportedNode[] = drafts.map((d, idx) => {
    const pos = positions.get(d.id) ?? { x: 80 + (idx % 4) * 360, y: 80 + Math.floor(idx / 4) * 260 };
    return {
      id: d.id,
      type: "markdown",
      x: pos.x,
      y: pos.y,
      width: 320,
      height: 220,
      zIndex: idx + 1,
      title: d.title,
      color: "#1e293b",
      markdown: d.markdown,
      tags: ["imported", "markdown"],
      createdAt: now,
      updatedAt: now,
    };
  });

  if (truncated) {
    warnings.push(`Import truncated to ${MAX_IMPORT_NODES} nodes / ${MAX_IMPORT_EDGES} edges.`);
  }

  return {
    source: "markdown-folder",
    nodes,
    edges,
    warnings,
    stats: { nodeCount: nodes.length, edgeCount: edges.length, truncated },
  };
}
