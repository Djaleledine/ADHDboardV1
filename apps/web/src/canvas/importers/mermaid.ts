import {
  layoutDagNodes,
  MAX_IMPORT_EDGES,
  MAX_IMPORT_NODES,
  MAX_TITLE_LENGTH,
  sanitizeImportedText,
  type ImportedEdge,
  type ImportedNode,
  type ImportResult,
} from "./index";

const NODE_COLORS = ["#bae6fd", "#bbf7d0", "#fef08a", "#ddd6fe", "#fbcfe8", "#fed7aa"] as const;

interface ParsedNodeToken {
  rawId: string;
  label: string;
}

function parseNodeToken(segment: string): ParsedNodeToken | null {
  const trimmed = segment.trim();
  if (!trimmed) return null;

  // Matches: A[Label], A(Label), A{Label}, A((Label)), A([Label]), A["Label"], or bare A
  const bracketMatch = trimmed.match(
    /^([A-Za-z0-9_.-]+)\s*(?:\(\(([\s\S]*?)\)\)|\(\[([\s\S]*?)\]\)|\[\[([\s\S]*?)\]\]|\[([\s\S]*?)\]|\(([\s\S]*?)\)|\{([\s\S]*?)\})$/
  );
  if (bracketMatch) {
    const rawId = bracketMatch[1]!;
    const rawLabel =
      bracketMatch[2] ??
      bracketMatch[3] ??
      bracketMatch[4] ??
      bracketMatch[5] ??
      bracketMatch[6] ??
      bracketMatch[7] ??
      rawId;
    const unquoted = rawLabel.trim().replace(/^["']|["']$/g, "");
    return {
      rawId,
      label: sanitizeImportedText(unquoted, MAX_TITLE_LENGTH) || rawId,
    };
  }

  const bareMatch = trimmed.match(/^([A-Za-z0-9_.-]+)$/);
  if (bareMatch) {
    const rawId = bareMatch[1]!;
    return { rawId, label: sanitizeImportedText(rawId, MAX_TITLE_LENGTH) };
  }

  return null;
}

/**
 * Parses Mermaid `flowchart`, `graph`, or `sequenceDiagram` text into sanitized
 * VeloCanvas nodes and labeled edges laid out deterministically via DAG layering.
 */
export function importMermaidGraph(src: string): ImportResult {
  const warnings: string[] = [];
  if (typeof src !== "string" || !src.trim()) {
    return {
      source: "mermaid",
      nodes: [],
      edges: [],
      warnings: ["Mermaid source is empty"],
      stats: { nodeCount: 0, edgeCount: 0, truncated: false },
    };
  }

  const lines = src.replace(/\r\n/g, "\n").split("\n");
  let direction: "LR" | "TD" = "LR";
  let isSequence = false;

  const nodeLabels = new Map<string, string>();
  const rawEdges: Array<{ from: string; to: string; label: string; dashed: boolean }> = [];
  let truncated = false;

  const ensureNode = (rawId: string, label?: string): string | null => {
    const key = rawId.replace(/[^a-zA-Z0-9_.-]/g, "_").slice(0, 64);
    if (!key) return null;
    if (!nodeLabels.has(key)) {
      if (nodeLabels.size >= MAX_IMPORT_NODES) {
        truncated = true;
        return null;
      }
      nodeLabels.set(key, sanitizeImportedText(label ?? key, MAX_TITLE_LENGTH) || key);
    } else if (label && label !== key) {
      nodeLabels.set(key, sanitizeImportedText(label, MAX_TITLE_LENGTH) || key);
    }
    return key;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("%%")) continue;

    // Header directives
    const flowHeader = line.match(/^(?:flowchart|graph)\s+(LR|RL|TD|TB|BT)\b/i);
    if (flowHeader) {
      const dir = flowHeader[1]!.toUpperCase();
      direction = dir === "TD" || dir === "TB" || dir === "BT" ? "TD" : "LR";
      continue;
    }
    if (/^sequenceDiagram\b/i.test(line)) {
      isSequence = true;
      direction = "LR";
      continue;
    }
    if (/^(?:subgraph|end|style|classDef|class|linkStyle|click)\b/i.test(line)) {
      continue;
    }

    if (isSequence) {
      const participantMatch = line.match(/^(?:participant|actor)\s+([A-Za-z0-9_.-]+)(?:\s+as\s+(.+))?$/i);
      if (participantMatch) {
        ensureNode(participantMatch[1]!, participantMatch[2] ?? participantMatch[1]!);
        continue;
      }
      const seqEdgeMatch = line.match(
        /^([A-Za-z0-9_.-]+)\s*(->>|-->>|->|-->|-x|--x)\s*([A-Za-z0-9_.-]+)\s*:\s*(.*)$/
      );
      if (seqEdgeMatch) {
        const from = ensureNode(seqEdgeMatch[1]!);
        const to = ensureNode(seqEdgeMatch[3]!);
        if (from && to && rawEdges.length < MAX_IMPORT_EDGES) {
          rawEdges.push({
            from,
            to,
            label: sanitizeImportedText(seqEdgeMatch[4] ?? "", MAX_TITLE_LENGTH),
            dashed: seqEdgeMatch[2]!.startsWith("--"),
          });
        }
        continue;
      }
    }

    // Flowchart edge: A[Start] -->|label| B[End]  OR  A -- text --> B  OR  A -.-> B
    const edgeMatch = line.match(
      /^(.+?)\s*(?:-->|-\.->|==>|--|-\.-)(?:\|([^|]*)\|)?\s*(.+)$/
    );
    if (edgeMatch) {
      const arrowToken = line.match(/-->|-\.->|==>|--|-\.-/)?.[0] ?? "-->";
      const fromToken = parseNodeToken(edgeMatch[1]!);
      const toToken = parseNodeToken(edgeMatch[3]!);
      if (fromToken && toToken) {
        const from = ensureNode(fromToken.rawId, fromToken.label);
        const to = ensureNode(toToken.rawId, toToken.label);
        if (from && to) {
          if (rawEdges.length >= MAX_IMPORT_EDGES) {
            truncated = true;
          } else {
            rawEdges.push({
              from,
              to,
              label: sanitizeImportedText(edgeMatch[2] ?? "", MAX_TITLE_LENGTH),
              dashed: arrowToken.includes("."),
            });
          }
        }
        continue;
      }
    }

    // Standalone node declaration
    const solo = parseNodeToken(line);
    if (solo) {
      ensureNode(solo.rawId, solo.label);
    }
  }

  const nodeIds = Array.from(nodeLabels.keys()).map((k) => `mmd-${k}`);
  const idFor = (k: string) => `mmd-${k}`;
  const layoutEdges = rawEdges.map((e) => ({
    fromNodeId: idFor(e.from),
    toNodeId: idFor(e.to),
  }));
  const positions = layoutDagNodes(nodeIds, layoutEdges, {
    direction,
    startX: 80,
    startY: 80,
    colGap: 300,
    rowGap: 180,
  });

  const now = Date.now();
  const nodes: ImportedNode[] = Array.from(nodeLabels.entries()).map(([key, label], idx) => {
    const id = idFor(key);
    const pos = positions.get(id) ?? { x: 80 + (idx % 4) * 300, y: 80 + Math.floor(idx / 4) * 180 };
    return {
      id,
      type: "sticky",
      x: pos.x,
      y: pos.y,
      width: 240,
      height: 120,
      zIndex: idx + 1,
      title: label,
      color: NODE_COLORS[idx % NODE_COLORS.length]!,
      text: label,
      fontSize: "md",
      tags: ["imported", "mermaid"],
      createdAt: now,
      updatedAt: now,
    };
  });

  const edges: ImportedEdge[] = rawEdges.map((e, idx) => ({
    id: `mmd-edge-${idx + 1}`,
    fromNodeId: idFor(e.from),
    toNodeId: idFor(e.to),
    fromSide: direction === "LR" ? "right" : "bottom",
    toSide: direction === "LR" ? "left" : "top",
    label: e.label,
    color: "#38bdf8",
    dashed: e.dashed,
    style: "curved",
  }));

  if (truncated) {
    warnings.push(`Import truncated to ${MAX_IMPORT_NODES} nodes / ${MAX_IMPORT_EDGES} edges.`);
  }

  return {
    source: "mermaid",
    nodes,
    edges,
    warnings,
    stats: { nodeCount: nodes.length, edgeCount: edges.length, truncated },
  };
}
