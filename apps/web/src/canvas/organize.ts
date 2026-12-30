import type { AnchorSide, CanvasEdge, CanvasNode } from "@velocanvas/sync";
import type { Point2D, RoutedConnector } from "../workers/engine-types";

export type AlignMode = "left" | "center-x" | "right" | "top" | "center-y" | "bottom";
export type DistributeAxis = "horizontal" | "vertical";

export function snapToGrid(value: number, gridSize = 20): number {
  return Math.round(value / gridSize) * gridSize;
}

/** Computes exact world-space anchor coordinates on any node side. */
export function getAnchorPoint(node: CanvasNode, side: AnchorSide, target?: CanvasNode): Point2D {
  let resolved: AnchorSide = side;
  if (resolved === "auto" && target) {
    const dx = target.x + target.width * 0.5 - (node.x + node.width * 0.5);
    const dy = target.y + target.height * 0.5 - (node.y + node.height * 0.5);
    if (Math.abs(dx) >= Math.abs(dy)) {
      resolved = dx >= 0 ? "right" : "left";
    } else {
      resolved = dy >= 0 ? "bottom" : "top";
    }
  }
  switch (resolved) {
    case "top":
      return { x: node.x + node.width * 0.5, y: node.y };
    case "right":
      return { x: node.x + node.width, y: node.y + node.height * 0.5 };
    case "bottom":
      return { x: node.x + node.width * 0.5, y: node.y + node.height };
    case "left":
      return { x: node.x, y: node.y + node.height * 0.5 };
    default:
      return { x: node.x + node.width * 0.5, y: node.y + node.height * 0.5 };
  }
}

/** Aligns 2+ nodes along an axis and returns { id, x, y } patches. */
export function alignNodes(
  nodes: CanvasNode[],
  mode: AlignMode
): { id: string; x: number; y: number }[] {
  if (nodes.length < 2) return [];
  const minX = Math.min(...nodes.map((n) => n.x));
  const maxX = Math.max(...nodes.map((n) => n.x + n.width));
  const midX = (minX + maxX) * 0.5;
  const minY = Math.min(...nodes.map((n) => n.y));
  const maxY = Math.max(...nodes.map((n) => n.y + n.height));
  const midY = (minY + maxY) * 0.5;

  return nodes.map((n) => {
    switch (mode) {
      case "left":
        return { id: n.id, x: minX, y: n.y };
      case "center-x":
        return { id: n.id, x: midX - n.width * 0.5, y: n.y };
      case "right":
        return { id: n.id, x: maxX - n.width, y: n.y };
      case "top":
        return { id: n.id, x: n.x, y: minY };
      case "center-y":
        return { id: n.id, x: n.x, y: midY - n.height * 0.5 };
      case "bottom":
        return { id: n.id, x: n.x, y: maxY - n.height };
    }
  });
}

/** Evenly distributes 3+ nodes horizontally or vertically. */
export function distributeNodes(
  nodes: CanvasNode[],
  axis: DistributeAxis
): { id: string; x: number; y: number }[] {
  if (nodes.length < 3) return [];
  if (axis === "horizontal") {
    const sorted = [...nodes].sort((a, b) => a.x - b.x);
    const first = sorted[0]!;
    const last = sorted[sorted.length - 1]!;
    const totalWidths = sorted.reduce((sum, n) => sum + n.width, 0);
    const span = last.x + last.width - first.x;
    const gap = (span - totalWidths) / (sorted.length - 1);
    let cursor = first.x;
    return sorted.map((n) => {
      const next = { id: n.id, x: cursor, y: n.y };
      cursor += n.width + gap;
      return next;
    });
  }

  const sorted = [...nodes].sort((a, b) => a.y - b.y);
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  const totalHeights = sorted.reduce((sum, n) => sum + n.height, 0);
  const span = last.y + last.height - first.y;
  const gap = (span - totalHeights) / (sorted.length - 1);
  let cursor = first.y;
  return sorted.map((n) => {
    const next = { id: n.id, x: n.x, y: cursor };
    cursor += n.height + gap;
    return next;
  });
}

/** Neatly arranges nodes into a non-overlapping grid starting at their current bounding box origin. */
export function autoArrangeGrid(
  nodes: CanvasNode[],
  gap = 28
): { id: string; x: number; y: number }[] {
  if (nodes.length === 0) return [];
  const startX = Math.min(...nodes.map((n) => n.x));
  const startY = Math.min(...nodes.map((n) => n.y));
  const cols = Math.max(1, Math.ceil(Math.sqrt(nodes.length)));

  const sorted = [...nodes].sort((a, b) => a.y - b.y || a.x - b.x);
  const patches: { id: string; x: number; y: number }[] = [];

  let rowY = startY;
  for (let i = 0; i < sorted.length; i += cols) {
    const rowNodes = sorted.slice(i, i + cols);
    let colX = startX;
    let maxRowH = 0;
    for (const n of rowNodes) {
      patches.push({ id: n.id, x: Math.round(colX), y: Math.round(rowY) });
      colX += n.width + gap;
      maxRowH = Math.max(maxRowH, n.height);
    }
    rowY += maxRowH + gap;
  }
  return patches;
}

/** Computes bounding box for a new Frame wrapping a set of nodes. */
export function computeWrapFrameBounds(
  nodes: CanvasNode[],
  padding = 48
): { x: number; y: number; width: number; height: number } | null {
  if (nodes.length === 0) return null;
  const minX = Math.min(...nodes.map((n) => n.x));
  const minY = Math.min(...nodes.map((n) => n.y));
  const maxX = Math.max(...nodes.map((n) => n.x + n.width));
  const maxY = Math.max(...nodes.map((n) => n.y + n.height));
  return {
    x: Math.round(minX - padding),
    y: Math.round(minY - padding),
    width: Math.round(maxX - minX + padding * 2),
    height: Math.round(maxY - minY + padding * 2),
  };
}

function pointToSegmentDistSq(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return (p.x - projX) ** 2 + (p.y - projY) ** 2;
}

/** Hit-tests a world coordinate against all edges so users can click any arrow to select/edit it. */
export function hitTestEdge(
  worldPt: Point2D,
  edges: CanvasEdge[],
  nodesById: Map<string, CanvasNode>,
  routedEdges: Map<string, RoutedConnector>,
  toleranceWorld: number
): CanvasEdge | null {
  const tolSq = toleranceWorld * toleranceWorld;
  let bestEdge: CanvasEdge | null = null;
  let bestDistSq = tolSq;

  for (const edge of edges) {
    const from = nodesById.get(edge.fromNodeId);
    const to = nodesById.get(edge.toNodeId);
    if (!from || !to) continue;

    let pts: Point2D[];
    const routed = routedEdges.get(edge.id);
    if (edge.style === "orthogonal" && routed && routed.points.length >= 2) {
      pts = routed.points;
    } else {
      const start = getAnchorPoint(from, edge.fromSide, to);
      const end = getAnchorPoint(to, edge.toSide, from);
      if (edge.style === "curved") {
        // Sample cubic Bezier curve into 10 segments for accurate hit-testing
        const cx = (start.x + end.x) * 0.5;
        pts = [];
        for (let i = 0; i <= 10; i++) {
          const t = i / 10;
          const mt = 1 - t;
          const x =
            mt * mt * mt * start.x +
            3 * mt * mt * t * cx +
            3 * mt * t * t * cx +
            t * t * t * end.x;
          const y =
            mt * mt * mt * start.y +
            3 * mt * mt * t * start.y +
            3 * mt * t * t * end.y +
            t * t * t * end.y;
          pts.push({ x, y });
        }
      } else {
        pts = [start, end];
      }
    }

    for (let i = 1; i < pts.length; i++) {
      const dSq = pointToSegmentDistSq(worldPt, pts[i - 1]!, pts[i]!);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestEdge = edge;
      }
    }
  }

  return bestEdge;
}

export interface SnapGuideLine {
  axis: "x" | "y";
  pos: number;
  start: number;
  end: number;
}

export interface SnapGuidesResult {
  snappedX: number;
  snappedY: number;
  guides: SnapGuideLine[];
}

/**
 * Figma-style magnetic smart alignment guides (mirrors Rust `compute_snap_guides` for 0ms drag feedback).
 */
export function computeSnapGuides(
  dragX: number,
  dragY: number,
  dragW: number,
  dragH: number,
  siblings: CanvasNode[],
  threshold = 6
): SnapGuidesResult {
  let bestDx = threshold + 1;
  let snappedX = dragX;
  let vGuide: SnapGuideLine | null = null;

  let bestDy = threshold + 1;
  let snappedY = dragY;
  let hGuide: SnapGuideLine | null = null;

  const dragCx = dragX + dragW * 0.5;
  const dragR = dragX + dragW;
  const dragCy = dragY + dragH * 0.5;
  const dragB = dragY + dragH;

  for (const s of siblings) {
    const sx = [s.x, s.x + s.width * 0.5, s.x + s.width];
    const dxPairs: [number, number][] = [
      [dragX, 0],
      [dragCx, -dragW * 0.5],
      [dragR, -dragW],
    ];
    for (const [dEdge, offset] of dxPairs) {
      for (const sEdge of sx) {
        const diff = Math.abs(sEdge - dEdge);
        if (diff <= threshold && diff < bestDx) {
          bestDx = diff;
          snappedX = sEdge + offset;
          vGuide = {
            axis: "x",
            pos: sEdge,
            start: Math.min(dragY, s.y) - 18,
            end: Math.max(dragB, s.y + s.height) + 18,
          };
        }
      }
    }

    const sy = [s.y, s.y + s.height * 0.5, s.y + s.height];
    const dyPairs: [number, number][] = [
      [dragY, 0],
      [dragCy, -dragH * 0.5],
      [dragB, -dragH],
    ];
    for (const [dEdge, offset] of dyPairs) {
      for (const sEdge of sy) {
        const diff = Math.abs(sEdge - dEdge);
        if (diff <= threshold && diff < bestDy) {
          bestDy = diff;
          snappedY = sEdge + offset;
          hGuide = {
            axis: "y",
            pos: sEdge,
            start: Math.min(dragX, s.x) - 18,
            end: Math.max(dragR, s.x + s.width) + 18,
          };
        }
      }
    }
  }

  const guides: SnapGuideLine[] = [];
  if (vGuide) guides.push(vGuide);
  if (hGuide) guides.push(hGuide);
  return { snappedX, snappedY, guides };
}

/** Human-readable label for all 15 canvas node types. */
export const NODE_TYPE_LABELS: Readonly<Record<CanvasNode["type"], string>> = {
  sticky: "Sticky Note",
  markdown: "Markdown",
  checklist: "Cross-List",
  miniapp: "Mini-App",
  pdf: "PDF",
  video: "Video",
  code: "Code Cell",
  kanban: "Kanban",
  frame: "Frame",
  image: "Image",
  gantt: "Gantt Timeline",
  table: "Live Table",
  chart: "Live Chart",
  mindmap: "Mind-Map",
  decision: "Decision Gate",
};

/** Computes the exact world-space midpoint of a connector matching renderer.ts. */
export function getEdgeMidpoint(
  edge: CanvasEdge,
  from: CanvasNode,
  to: CanvasNode,
  routed?: RoutedConnector
): Point2D {
  if (edge.style === "orthogonal" && routed && routed.points.length >= 2) {
    return routed.label_position;
  }
  const start = getAnchorPoint(from, edge.fromSide, to);
  const end = getAnchorPoint(to, edge.toSide, from);
  return { x: (start.x + end.x) * 0.5, y: (start.y + end.y) * 0.5 };
}

