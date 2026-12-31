import type {
  AnchorSide,
  CanvasEdge,
  CanvasNode,
  CanvasStroke,
  EdgeAnimationStyle,
  PeerAwarenessState,
} from "@velocanvas/sync";
import {
  DOM_LOD_THRESHOLD,
  LOW_POWER_MAX_MOUNTED_DOM_NODES,
  MAX_MOUNTED_DOM_NODES,
  type CameraState,
  worldToScreen,
} from "./camera";
import { getAnchorPoint, type SnapGuideLine } from "./organize";
import {
  NODE_TYPE_IDS,
  RENDER_BUF_STRIDE,
  unpackHexColorRgb,
  type Point2D,
  type RoutedConnector,
} from "../workers/engine-types";

export interface RenderFrameParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  dpr: number;
  camera: CameraState;
  nodesById: Map<string, CanvasNode>;
  visibleNodeIds: string[];
  edges: CanvasEdge[];
  routedEdges: Map<string, RoutedConnector>;
  strokes: CanvasStroke[];
  activeStrokePoints: { x: number; y: number; pressure: number }[] | null;
  activeStrokeColor: string;
  activeStrokeWidth: number;
  selectedNodeIds: Set<string>;
  selectedEdgeId: string | null;
  taskFocusMode: boolean;
  marquee: { startX: number; startY: number; endX: number; endY: number } | null;
  peers: PeerAwarenessState[];
  connectingFrom: { nodeId: string; side: AnchorSide } | null;
  pointerWorld: Point2D | null;
  animTimeSec?: number;
  snapGuides?: SnapGuideLine[];
  theme?: "dark" | "light" | "amoled";
  renderBuffer?: Float32Array;
  lowPower?: boolean;
  dimmedPredicate?: ((nodeId: string) => boolean) | null;
  maxMountedDomNodes?: number;
}

const FRAME_TYPE_ID = NODE_TYPE_IDS.frame ?? 9;
const CHECKLIST_TYPE_ID = NODE_TYPE_IDS.checklist ?? 3;
const MINIAPP_TYPE_ID = NODE_TYPE_IDS.miniapp ?? 4;
const GANTT_TYPE_ID = NODE_TYPE_IDS.gantt ?? 10;
const TABLE_TYPE_ID = NODE_TYPE_IDS.table ?? 11;
const CHART_TYPE_ID = NODE_TYPE_IDS.chart ?? 12;
const MINDMAP_TYPE_ID = NODE_TYPE_IDS.mindmap ?? 13;
const DECISION_TYPE_ID = NODE_TYPE_IDS.decision ?? 14;

function getTypeAccentBorder(typeId: number): string {
  switch (typeId) {
    case CHECKLIST_TYPE_ID:
      return "rgba(52,211,153,0.55)";
    case MINIAPP_TYPE_ID:
      return "rgba(167,139,250,0.6)";
    case GANTT_TYPE_ID:
      return "rgba(56,189,248,0.6)";
    case TABLE_TYPE_ID:
      return "rgba(16,185,129,0.55)";
    case CHART_TYPE_ID:
      return "rgba(139,92,246,0.6)";
    case MINDMAP_TYPE_ID:
      return "rgba(236,72,153,0.55)";
    case DECISION_TYPE_ID:
      return "rgba(245,158,11,0.6)";
    default:
      return "rgba(255,255,255,0.16)";
  }
}

function getNodeTypeAccent(nodeType: CanvasNode["type"]): string {
  switch (nodeType) {
    case "checklist":
      return "#34d399";
    case "miniapp":
      return "#a78bfa";
    case "gantt":
      return "#38bdf8";
    case "table":
      return "#10b981";
    case "chart":
      return "#8b5cf6";
    case "mindmap":
      return "#ec4899";
    case "decision":
      return "#f59e0b";
    case "kanban":
      return "#06b6d4";
    case "code":
      return "#22c55e";
    case "markdown":
      return "#60a5fa";
    default:
      return "#94a3b8";
  }
}

function getNodeTypeLabel(node: CanvasNode): string {
  switch (node.type) {
    case "gantt":
      return "GANTT";
    case "table":
      return "TABLE";
    case "chart":
      return `CHART · ${node.chartKind.toUpperCase()}`;
    case "mindmap":
      return "MIND-MAP";
    case "decision":
      return "DECISION";
    case "miniapp":
      return node.appKind.toUpperCase();
    default:
      return node.type.toUpperCase();
  }
}

/**
 * High-DPI 60 FPS HTML5 Canvas2D renderer.
 * Draws directly from the Rust/WASM stride-8 Float32Array render buffer when in LOD mode
 * and strips animations/blurs cleanly when `lowPower` is active.
 */
export function renderCanvasFrame(params: RenderFrameParams): void {
  const {
    ctx,
    width,
    height,
    dpr,
    camera,
    nodesById,
    visibleNodeIds,
    edges,
    routedEdges,
    strokes,
    activeStrokePoints,
    activeStrokeColor,
    activeStrokeWidth,
    selectedNodeIds,
    selectedEdgeId,
    taskFocusMode,
    marquee,
    peers,
    connectingFrom,
    pointerWorld,
    animTimeSec = 0,
    snapGuides = [],
    theme = "dark",
    renderBuffer,
    lowPower = false,
    dimmedPredicate = null,
    maxMountedDomNodes,
  } = params;

  const effectiveDomCap =
    maxMountedDomNodes ?? (lowPower ? LOW_POWER_MAX_MOUNTED_DOM_NODES : MAX_MOUNTED_DOM_NODES);
  const effectiveAnimTime = lowPower ? 0 : animTimeSec;

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // 1. Background
  ctx.fillStyle = theme === "light" ? "#f4f6fa" : theme === "amoled" ? "#000000" : "#0b0f19";
  ctx.fillRect(0, 0, width, height);

  // 2. Adaptive Infinite Dot Grid
  drawInfiniteGrid(ctx, width, height, camera, theme);

  // Enter World Space
  ctx.save();
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);

  const useLodCards = camera.zoom < DOM_LOD_THRESHOLD || visibleNodeIds.length > effectiveDomCap;
  const isLightTheme = theme === "light";

  // 3. Presentation Frames (rendered beneath cards; outline only, title rendered by DOM FrameNode unless LOD)
  for (const id of visibleNodeIds) {
    const node = nodesById.get(id);
    if (!node || node.type !== "frame") continue;
    drawFrameBackdrop(ctx, node, selectedNodeIds.has(node.id), camera.zoom, isLightTheme, useLodCards);
  }

  // 4. Smart Connectors / Edges with over-the-line animations (static when lowPower)
  for (const edge of edges) {
    const from = nodesById.get(edge.fromNodeId);
    const to = nodesById.get(edge.toNodeId);
    if (!from || !to) continue;
    const routed = routedEdges.get(edge.id);
    const edgeDimmed = Boolean(
      dimmedPredicate && (dimmedPredicate(edge.fromNodeId) || dimmedPredicate(edge.toNodeId))
    );
    drawConnector(
      ctx,
      edge,
      from,
      to,
      routed,
      edge.id === selectedEdgeId,
      camera.zoom,
      effectiveAnimTime,
      lowPower,
      edgeDimmed ? 0.1 : 1
    );
  }

  // Live rubber-band connector preview while dragging or clicking to connect a new arrow
  if (connectingFrom && pointerWorld) {
    const from = nodesById.get(connectingFrom.nodeId);
    if (from) {
      const startPt = getAnchorPoint(from, connectingFrom.side);
      ctx.save();
      ctx.strokeStyle = isLightTheme ? "#1f5fd6" : "#38bdf8";
      ctx.fillStyle = isLightTheme ? "#1f5fd6" : "#38bdf8";
      ctx.lineWidth = 2.2 / camera.zoom;
      ctx.setLineDash([6 / camera.zoom, 4 / camera.zoom]);
      if (!lowPower) {
        ctx.lineDashOffset = (-effectiveAnimTime * 36) / camera.zoom;
      }
      ctx.beginPath();
      ctx.moveTo(startPt.x, startPt.y);
      ctx.lineTo(pointerWorld.x, pointerWorld.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const angle = Math.atan2(pointerWorld.y - startPt.y, pointerWorld.x - startPt.x);
      drawArrowHead(ctx, pointerWorld, angle, 10 / camera.zoom);
      ctx.restore();
    }
  }

  // 5. Simplified LOD Canvas Cards when zoomed out or over DOM cap
  if (useLodCards) {
    const canUseFlatBuffer =
      Boolean(renderBuffer && renderBuffer.length >= RENDER_BUF_STRIDE) &&
      !dimmedPredicate &&
      !taskFocusMode &&
      selectedNodeIds.size === 0;

    if (canUseFlatBuffer && renderBuffer) {
      drawLodCardsFromBuffer(ctx, renderBuffer, camera.zoom);
    } else {
      for (const id of visibleNodeIds) {
        const node = nodesById.get(id);
        if (!node || node.type === "frame") continue;
        const focusDimmed = dimmedPredicate ? dimmedPredicate(node.id) : false;
        const isTask =
          node.type === "checklist" ||
          node.type === "kanban" ||
          (node.type === "markdown" && /- \[[ xX]\] /.test(node.markdown));
        const alpha = focusDimmed ? 0.1 : taskFocusMode && !isTask ? 0.24 : 1;
        drawLodCard(ctx, node, selectedNodeIds.has(node.id), alpha, camera.zoom, isLightTheme);
      }
    }
  }

  // 6. Freehand Vector Ink Strokes
  for (const stroke of strokes) {
    drawInkStroke(ctx, stroke.points, stroke.color, stroke.width, stroke.opacity);
  }
  if (activeStrokePoints && activeStrokePoints.length > 1) {
    drawInkStroke(ctx, activeStrokePoints, activeStrokeColor, activeStrokeWidth, 1);
  }

  // 7. Peer selection highlights in world space
  for (const peer of peers) {
    for (const nodeId of peer.selectedNodeIds) {
      const node = nodesById.get(nodeId);
      if (!node) continue;
      ctx.save();
      ctx.strokeStyle = peer.user.color;
      ctx.lineWidth = 2.5 / camera.zoom;
      ctx.strokeRect(
        node.x - 3 / camera.zoom,
        node.y - 3 / camera.zoom,
        node.width + 6 / camera.zoom,
        node.height + 6 / camera.zoom
      );
      ctx.restore();
    }
  }

  // 7.5 Smart Alignment Guides
  if (snapGuides.length > 0) {
    ctx.save();
    ctx.strokeStyle = "#f43f5e";
    ctx.lineWidth = 1.4 / camera.zoom;
    ctx.setLineDash([4 / camera.zoom, 3 / camera.zoom]);
    for (const g of snapGuides) {
      ctx.beginPath();
      if (g.axis === "x") {
        ctx.moveTo(g.pos, g.start);
        ctx.lineTo(g.pos, g.end);
      } else {
        ctx.moveTo(g.start, g.pos);
        ctx.lineTo(g.end, g.pos);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // 8. Selection Marquee
  if (marquee) {
    const x = Math.min(marquee.startX, marquee.endX);
    const y = Math.min(marquee.startY, marquee.endY);
    const w = Math.abs(marquee.endX - marquee.startX);
    const h = Math.abs(marquee.endY - marquee.startY);
    ctx.fillStyle = "rgba(56, 189, 248, 0.12)";
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1.5 / camera.zoom;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
  }

  ctx.restore(); // Exit World Space

  // 9. Multiplayer Peer Cursors (drawn in crisp screen space)
  for (const peer of peers) {
    if (!peer.cursor) continue;
    const screen = worldToScreen(peer.cursor, camera);
    if (screen.x < -50 || screen.y < -50 || screen.x > width + 50 || screen.y > height + 50) {
      continue;
    }
    drawPeerCursor(ctx, screen.x, screen.y, peer.user.name, peer.user.color);
  }

  ctx.restore();
}

/**
 * Zero-lookup fast path iterating directly over the stride-8 transferable buffer
 * produced by Rust/WASM `build_render_buffer`:
 * `[x, y, width, height, z_index, lod_level, node_type_id, color_packed]`.
 */
function drawLodCardsFromBuffer(
  ctx: CanvasRenderingContext2D,
  buffer: Float32Array,
  zoom: number
): void {
  const borderWidth = 1.2 / Math.max(zoom, 0.05);
  ctx.lineWidth = borderWidth;

  for (let i = 0; i + RENDER_BUF_STRIDE <= buffer.length; i += RENDER_BUF_STRIDE) {
    const x = buffer[i]!;
    const y = buffer[i + 1]!;
    const w = buffer[i + 2]!;
    const h = buffer[i + 3]!;
    // buffer[i + 4] is z_index (already sorted back-to-front by Rust)
    const lod = buffer[i + 5]!;
    const typeId = buffer[i + 6]!;
    const colorPacked = buffer[i + 7]!;

    if (typeId === FRAME_TYPE_ID) continue;

    ctx.fillStyle = unpackHexColorRgb(colorPacked);
    ctx.fillRect(x, y, w, h);

    if (lod < 2) {
      ctx.strokeStyle =
        typeId === CHECKLIST_TYPE_ID
          ? "rgba(52,211,153,0.55)"
          : typeId === MINIAPP_TYPE_ID
            ? "rgba(167,139,250,0.6)"
            : "rgba(255,255,255,0.16)";
      ctx.strokeRect(x, y, w, h);
    }
  }
}

function drawInfiniteGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: CameraState,
  theme: "dark" | "light" | "amoled" = "dark"
): void {
  let step = 32;
  while (step * camera.zoom < 18) step *= 2;
  while (step * camera.zoom > 80) step /= 2;

  const startX = Math.floor(camera.x / step) * step;
  const startY = Math.floor(camera.y / step) * step;
  const endX = camera.x + width / camera.zoom;
  const endY = camera.y + height / camera.zoom;

  ctx.fillStyle =
    theme === "light" ? "rgba(71, 85, 105, 0.18)" : "rgba(148, 163, 184, 0.16)";
  const dotRadius = Math.max(1, Math.min(2, camera.zoom * 1.4));

  for (let wx = startX; wx <= endX; wx += step) {
    const sx = (wx - camera.x) * camera.zoom;
    for (let wy = startY; wy <= endY; wy += step) {
      const sy = (wy - camera.y) * camera.zoom;
      ctx.fillRect(sx - dotRadius * 0.5, sy - dotRadius * 0.5, dotRadius, dotRadius);
    }
  }
}

function drawFrameBackdrop(
  ctx: CanvasRenderingContext2D,
  node: CanvasNode,
  selected: boolean,
  zoom: number,
  isLightTheme: boolean,
  drawTitle: boolean
): void {
  ctx.save();
  ctx.fillStyle = "transparent";
  ctx.strokeStyle = selected
    ? isLightTheme
      ? "#1f5fd6"
      : "#38bdf8"
    : isLightTheme
      ? "rgba(71, 85, 105, 0.45)"
      : "rgba(148, 163, 184, 0.4)";
  ctx.lineWidth = (selected ? 2 : 1.25) / zoom;
  ctx.setLineDash([8 / zoom, 6 / zoom]);
  ctx.strokeRect(node.x, node.y, node.width, node.height);
  ctx.setLineDash([]);

  if (drawTitle) {
    ctx.fillStyle = isLightTheme ? "#475569" : "#94a3b8";
    ctx.font = `600 ${Math.max(13, 13 / zoom)}px Inter, system-ui, sans-serif`;
    ctx.fillText(node.title, node.x + 8 / zoom, node.y - 8 / zoom);
  }
  ctx.restore();
}

function drawLodCard(
  ctx: CanvasRenderingContext2D,
  node: CanvasNode,
  selected: boolean,
  alpha: number,
  zoom: number,
  isLightTheme: boolean
): void {
  ctx.save();
  if (alpha < 1) ctx.globalAlpha = alpha;
  const accent = getNodeTypeAccent(node.type);
  const fallbackBg =
    node.type === "sticky"
      ? isLightTheme
        ? "#ffe692"
        : "#4b4020"
      : isLightTheme
        ? "#ffffff"
        : "#1e293b";
  ctx.fillStyle = node.color && node.color !== "transparent" ? node.color : fallbackBg;
  ctx.strokeStyle = selected
    ? isLightTheme
      ? "#1f5fd6"
      : "#38bdf8"
    : node.type === "checklist" ||
        node.type === "miniapp" ||
        node.type === "gantt" ||
        node.type === "table" ||
        node.type === "chart" ||
        node.type === "mindmap" ||
        node.type === "decision"
      ? accent
      : isLightTheme
        ? "rgba(148, 163, 184, 0.6)"
        : "rgba(255,255,255,0.16)";
  ctx.lineWidth = (selected ? 3 : 1.4) / zoom;

  const r = Math.min(10, node.width * 0.1, node.height * 0.1);
  ctx.beginPath();
  ctx.roundRect(node.x, node.y, node.width, node.height, r);
  ctx.fill();
  ctx.stroke();

  if (zoom > 0.11) {
    ctx.fillStyle =
      node.type === "sticky"
        ? isLightTheme
          ? "#20252e"
          : "#f8fafc"
        : isLightTheme
          ? "#0f172a"
          : "#f8fafc";
    ctx.font = `600 ${Math.min(18, Math.max(10, 14 / zoom))}px Inter, system-ui, sans-serif`;
    ctx.fillText(node.title.slice(0, 26), node.x + 12, node.y + 28, node.width - 24);

    const innerX = node.x + 12;
    const innerY = node.y + 42;
    const innerW = Math.max(24, node.width - 24);
    const innerH = Math.max(20, node.height - 54);

    if (node.type === "checklist" && node.items.length > 0) {
      const done = node.items.filter((i) => i.done).length;
      const pct = done / node.items.length;
      ctx.fillStyle = "rgba(30,41,59,0.9)";
      ctx.fillRect(innerX, innerY, innerW, 6);
      ctx.fillStyle = "#34d399";
      ctx.fillRect(innerX, innerY, innerW * pct, 6);
    } else if (node.type === "miniapp") {
      ctx.fillStyle = "rgba(167,139,250,0.22)";
      ctx.fillRect(innerX, innerY, Math.min(96, innerW), 16);
      ctx.fillStyle = "#c4b5fd";
      ctx.font = `600 ${Math.min(11, Math.max(8, 10 / zoom))}px Inter, system-ui, sans-serif`;
      ctx.fillText(getNodeTypeLabel(node), innerX + 5, innerY + 11, Math.min(86, innerW));
      if (node.appKind === "slider" && Array.isArray(node.state?.params)) {
        const params = node.state.params as Array<{ name?: string; value?: number }>;
        ctx.fillStyle = "rgba(226,232,240,0.85)";
        ctx.font = `500 ${Math.min(11, Math.max(8, 10 / zoom))}px Inter, system-ui, sans-serif`;
        const summary = params
          .slice(0, 3)
          .map((p) => `${p.name ?? "p"}=${p.value ?? 0}`)
          .join(" · ");
        if (summary) ctx.fillText(summary, innerX, innerY + 34, innerW);
      }
    } else if (node.type === "gantt") {
      const tasks = node.tasks;
      const avg =
        tasks.length > 0
          ? Math.round(tasks.reduce((sum, t) => sum + t.progress, 0) / tasks.length)
          : 0;
      const shown = Math.min(4, Math.max(1, tasks.length));
      const rowH = Math.min(12, Math.max(6, (innerH - 22) / shown - 4));
      for (let i = 0; i < shown; i++) {
        const t = tasks[i];
        const y = innerY + i * (rowH + 6);
        ctx.fillStyle = "rgba(148,163,184,0.2)";
        ctx.fillRect(innerX, y, innerW, rowH);
        const barStart = (i * 0.14) % 0.45;
        const barW = innerW * Math.max(0.22, Math.min(0.65, 0.35 + (t ? (t.progress / 100) * 0.25 : 0.2)));
        ctx.fillStyle = t?.color || accent;
        ctx.fillRect(innerX + innerW * barStart, y, Math.min(innerW * (1 - barStart), barW), rowH);
      }
      ctx.fillStyle = "#38bdf8";
      ctx.font = `600 ${Math.min(11, Math.max(8, 10 / zoom))}px Inter, system-ui, sans-serif`;
      ctx.fillText(`GANTT · ${avg}% avg · ${tasks.length} tasks`, innerX, node.y + node.height - 12, innerW);
    } else if (node.type === "table") {
      const cols = Math.min(4, Math.max(2, node.columns.length));
      const rows = Math.min(4, Math.max(2, node.rows.length + 1));
      const cw = (innerW - (cols - 1) * 3) / cols;
      const ch = Math.min(16, (innerH - 22 - (rows - 1) * 3) / rows);
      for (let rIdx = 0; rIdx < rows; rIdx++) {
        for (let cIdx = 0; cIdx < cols; cIdx++) {
          ctx.fillStyle = rIdx === 0 ? "rgba(16,185,129,0.4)" : "rgba(148,163,184,0.18)";
          ctx.fillRect(innerX + cIdx * (cw + 3), innerY + rIdx * (ch + 3), cw, ch);
        }
      }
      ctx.fillStyle = "#34d399";
      ctx.font = `600 ${Math.min(11, Math.max(8, 10 / zoom))}px Inter, system-ui, sans-serif`;
      ctx.fillText(`TABLE · ${node.rows.length} rows`, innerX, node.y + node.height - 12, innerW);
    } else if (node.type === "chart") {
      const pts = node.series;
      const maxVal = Math.max(1, ...pts.map((p) => Math.abs(p.value)));
      const barAreaH = Math.min(64, Math.max(20, innerH - 24));
      if (node.chartKind === "donut") {
        const cx = innerX + Math.min(innerW * 0.5, 36);
        const cy = innerY + barAreaH * 0.5;
        const rad = Math.min(24, barAreaH * 0.45);
        ctx.strokeStyle = "rgba(148,163,184,0.22)";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = accent;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, -Math.PI * 0.5, Math.PI * 0.9);
        ctx.stroke();
      } else {
        const count = Math.max(1, Math.min(6, pts.length));
        const bw = (innerW - (count - 1) * 4) / count;
        for (let i = 0; i < count; i++) {
          const val = pts[i]?.value ?? 0;
          const bh = Math.max(4, (Math.abs(val) / maxVal) * barAreaH);
          ctx.fillStyle = pts[i]?.color || accent;
          ctx.fillRect(innerX + i * (bw + 4), innerY + barAreaH - bh, bw, bh);
        }
      }
      const primary = pts[pts.length - 1]?.value ?? pts[0]?.value ?? 0;
      ctx.fillStyle = "#c4b5fd";
      ctx.font = `600 ${Math.min(11, Math.max(8, 10 / zoom))}px Inter, system-ui, sans-serif`;
      ctx.fillText(`${getNodeTypeLabel(node)} · ${primary}${node.unit ?? ""}`, innerX, node.y + node.height - 12, innerW);
    } else if (node.type === "mindmap") {
      const rootW = Math.min(72, innerW * 0.36);
      const rootY = innerY + Math.min(26, innerH * 0.35);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.roundRect(innerX, rootY, rootW, 18, 9);
      ctx.fill();
      const branches = node.branches.slice(0, 4);
      const bx = innerX + rootW + 16;
      const bw = Math.max(20, innerW - rootW - 16);
      branches.forEach((b, idx) => {
        const by = innerY + idx * 18;
        ctx.fillStyle = b.color || "rgba(236,72,153,0.3)";
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, 12, 6);
        ctx.fill();
      });
      ctx.fillStyle = "#f9a8d4";
      ctx.font = `600 ${Math.min(11, Math.max(8, 10 / zoom))}px Inter, system-ui, sans-serif`;
      ctx.fillText(`MIND-MAP · ${node.branches.length} nodes`, innerX, node.y + node.height - 12, innerW);
    } else if (node.type === "decision") {
      const statusColor =
        node.status === "approved"
          ? "#10b981"
          : node.status === "rejected"
            ? "#f43f5e"
            : node.status === "review"
              ? "#38bdf8"
              : "#f59e0b";
      ctx.fillStyle = statusColor;
      ctx.beginPath();
      ctx.roundRect(innerX, innerY, Math.min(92, innerW), 18, 9);
      ctx.fill();
      ctx.fillStyle = "#0f172a";
      ctx.font = `700 ${Math.min(10, Math.max(8, 9 / zoom))}px Inter, system-ui, sans-serif`;
      ctx.fillText(node.status.toUpperCase(), innerX + 8, innerY + 12, 76);
      ctx.fillStyle = "#fcd34d";
      ctx.font = `600 ${Math.min(11, Math.max(8, 10 / zoom))}px Inter, system-ui, sans-serif`;
      ctx.fillText(`DECISION · ${node.options.length} options`, innerX, node.y + node.height - 12, innerW);
    }
  }
  ctx.restore();
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  tip: Point2D,
  angle: number,
  headLen: number
): void {
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.lineTo(
    tip.x - headLen * Math.cos(angle - Math.PI / 6),
    tip.y - headLen * Math.sin(angle - Math.PI / 6)
  );
  ctx.lineTo(
    tip.x - headLen * Math.cos(angle + Math.PI / 6),
    tip.y - headLen * Math.sin(angle + Math.PI / 6)
  );
  ctx.closePath();
  ctx.fill();
}

function samplePolyline(pts: Point2D[], t: number): Point2D {
  if (pts.length === 0) return { x: 0, y: 0 };
  if (pts.length === 1) return pts[0]!;
  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i]!.x - pts[i - 1]!.x;
    const dy = pts[i]!.y - pts[i - 1]!.y;
    const len = Math.hypot(dx, dy);
    segLens.push(len);
    totalLen += len;
  }
  if (totalLen < 1e-4) return pts[0]!;
  let target = Math.max(0, Math.min(1, t)) * totalLen;
  for (let i = 0; i < segLens.length; i++) {
    const len = segLens[i]!;
    if (target <= len || i === segLens.length - 1) {
      const localT = len > 1e-4 ? target / len : 0;
      const a = pts[i]!;
      const b = pts[i + 1]!;
      return { x: a.x + (b.x - a.x) * localT, y: a.y + (b.y - a.y) * localT };
    }
    target -= len;
  }
  return pts[pts.length - 1]!;
}

function sampleCubicBezier(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  };
}

function drawConnector(
  ctx: CanvasRenderingContext2D,
  edge: CanvasEdge,
  from: CanvasNode,
  to: CanvasNode,
  routed: RoutedConnector | undefined,
  selected: boolean,
  zoom: number,
  animTimeSec: number,
  lowPower: boolean,
  alpha: number = 1
): void {
  ctx.save();
  if (alpha < 1) ctx.globalAlpha = alpha;
  const baseWidth = edge.strokeWidth ?? 2;
  const hasBindingError = Boolean(edge.bindings?.some((b) => Boolean(b.error)));
  const color = hasBindingError ? "#f43f5e" : edge.color || "#94a3b8";
  const arrowHead = edge.arrowHead ?? "end";
  const animStyle: EdgeAnimationStyle =
    edge.animationStyle ?? (edge.animated ? "flow" : "none");

  let startPt: Point2D;
  let startAngle: number;
  let endPt: Point2D;
  let endAngle: number;
  let labelPt: Point2D;
  let sampler: (t: number) => Point2D;

  const tracePath = () => {
    if (edge.style === "orthogonal" && routed && routed.points.length >= 2) {
      const pts = routed.points;
      ctx.beginPath();
      ctx.moveTo(pts[0]!.x, pts[0]!.y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i]!.x, pts[i]!.y);
      }
      startPt = pts[0]!;
      startAngle = Math.atan2(pts[0]!.y - pts[1]!.y, pts[0]!.x - pts[1]!.x);
      endPt = pts[pts.length - 1]!;
      endAngle = routed.end_angle;
      labelPt = routed.label_position;
      sampler = (t) => samplePolyline(pts, t);
    } else {
      const s = getAnchorPoint(from, edge.fromSide, to);
      const e = getAnchorPoint(to, edge.toSide, from);
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      if (edge.style === "curved") {
        const cx = (s.x + e.x) * 0.5;
        ctx.bezierCurveTo(cx, s.y, cx, e.y, e.x, e.y);
        startAngle = Math.atan2(0, s.x - cx);
        endAngle = Math.atan2(0, e.x - cx);
        const cp1 = { x: cx, y: s.y };
        const cp2 = { x: cx, y: e.y };
        sampler = (t) => sampleCubicBezier(s, cp1, cp2, e, t);
      } else {
        ctx.lineTo(e.x, e.y);
        startAngle = Math.atan2(s.y - e.y, s.x - e.x);
        endAngle = Math.atan2(e.y - s.y, e.x - s.x);
        sampler = (t) => ({ x: s.x + (e.x - s.x) * t, y: s.y + (e.y - s.y) * t });
      }
      startPt = s;
      endPt = e;
      labelPt = { x: (s.x + e.x) * 0.5, y: (s.y + e.y) * 0.5 };
    }
  };

  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (selected || hasBindingError) {
    tracePath();
    ctx.strokeStyle = selected ? "rgba(56, 189, 248, 0.35)" : "rgba(244, 63, 94, 0.25)";
    ctx.lineWidth = (baseWidth + (selected ? 6 : 5)) / zoom;
    ctx.setLineDash([]);
    ctx.stroke();
  }

  tracePath();
  ctx.strokeStyle = selected ? "#38bdf8" : color;
  ctx.fillStyle = selected ? "#38bdf8" : color;
  ctx.lineWidth = baseWidth / zoom;

  if (animStyle === "flow") {
    ctx.setLineDash([10 / zoom, 7 / zoom]);
    if (!lowPower) {
      ctx.lineDashOffset = (-animTimeSec * 44) / zoom;
    }
  } else if (edge.dashed) {
    ctx.setLineDash([8 / zoom, 6 / zoom]);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;

  if (!lowPower && animStyle === "pulse") {
    const t = (animTimeSec * 0.45) % 1;
    const pt = sampler!(t);
    const orbR = (4.5 + baseWidth * 0.4) / zoom;
    ctx.save();
    ctx.shadowColor = selected ? "#38bdf8" : color;
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, orbR * 0.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = selected ? "#38bdf8" : color;
    ctx.lineWidth = 2.2 / zoom;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, orbR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (!lowPower && animStyle === "spark") {
    const offsets = [0, 0.5];
    for (const off of offsets) {
      const headT = (animTimeSec * 0.72 + off) % 1;
      for (let step = 4; step >= 0; step--) {
        const trailT = Math.max(0, headT - step * 0.018);
        const pt = sampler!(trailT);
        const alpha = (1 - step / 5) * 0.9;
        const r = (4.2 - step * 0.55) / zoom;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = step === 0 ? "#ffffff" : selected ? "#38bdf8" : color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(1 / zoom, r), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  const headLen = (9 + baseWidth) / zoom;
  if (arrowHead === "end" || arrowHead === "both") {
    drawArrowHead(ctx, endPt!, endAngle!, headLen);
  }
  if (arrowHead === "both") {
    drawArrowHead(ctx, startPt!, startAngle!, headLen);
  }

  if (edge.label.trim()) {
    ctx.font = `500 ${12 / zoom}px Inter, system-ui, sans-serif`;
    const metrics = ctx.measureText(edge.label);
    const padX = 7 / zoom;
    const padY = 4 / zoom;
    const bw = metrics.width + padX * 2;
    const bh = 18 / zoom + padY;
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = selected ? "#38bdf8" : "rgba(148, 163, 184, 0.35)";
    ctx.lineWidth = 1 / zoom;
    ctx.beginPath();
    ctx.roundRect(labelPt!.x - bw * 0.5, labelPt!.y - bh * 0.5, bw, bh, 5 / zoom);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#e2e8f0";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(edge.label, labelPt!.x, labelPt!.y);
  }
  ctx.restore();
}

function drawInkStroke(
  ctx: CanvasRenderingContext2D,
  points: { x: number; y: number; pressure: number }[],
  color: string,
  baseWidth: number,
  opacity: number
): void {
  if (points.length < 2) return;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const p = Math.max(0.2, Math.min(1, (a.pressure + b.pressure) * 0.5));
    ctx.lineWidth = Math.max(1, baseWidth * p);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPeerCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  name: string,
  color: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = "#0b0f19";
  ctx.lineWidth = 1.5;

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 16);
  ctx.lineTo(4.5, 12.5);
  ctx.lineTo(10.5, 13.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.font = "600 11px Inter, system-ui, sans-serif";
  const tw = ctx.measureText(name).width;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(10, 12, tw + 12, 20, 6);
  ctx.fill();

  ctx.fillStyle = "#0b0f19";
  ctx.fillText(name, 16, 25.5);
  ctx.restore();
}
