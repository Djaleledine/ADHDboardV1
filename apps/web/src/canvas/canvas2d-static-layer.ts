/**
 * Pure-Canvas2D static node renderer consuming Rust/WASM stride-8 visible rects.
 *
 * Renders unselected stickies, frames, and cards directly onto `<canvas>` with
 * ZERO mounted DOM nodes — keeping 500–1,000+ card boards smoothly at 60 FPS
 * while React DOM mounts strictly for the 1 actively edited/focused node.
 */

export const RENDER_BUFFER_STRIDE = 8;

export interface StaticNodeStyle {
  id: string;
  type?: string;
  title?: string;
  text?: string;
  color?: string;
  selected?: boolean;
  dimmed?: boolean;
  /** Optional summary hint shown as a compact pill on LOD cards (e.g. "65%", "4 rows", "APPROVED"). */
  badge?: string;
}

export interface Canvas2dStaticLayerOptions {
  cameraX: number;
  cameraY: number;
  zoom: number;
  viewportWidth: number;
  viewportHeight: number;
  /** Skip drawing this node ID because React DOM mounts the active editor overlay. */
  activeEditingNodeId?: string | null;
  /** Optional map of node IDs to metadata for text/title/color rendering. */
  nodeMetaById?: ReadonlyMap<string, StaticNodeStyle>;
  /** Optional ID lookup parallel to the stride-8 buffer (`index = offset / 8`). */
  nodeIdsByIndex?: readonly string[];
  /** Low-power mode skips drop shadows and text detail when zoomed out. */
  lowPower?: boolean;
  theme?: "dark" | "light" | "amoled";
}

export interface StaticLayerRenderStats {
  drawnCount: number;
  skippedActiveCount: number;
  culledCount: number;
}

interface NodeTypeVisual {
  accent: string;
  label: string;
  darkBg: string;
  lightBg: string;
}

const NODE_TYPE_VISUALS: Readonly<Record<string, NodeTypeVisual>> = {
  sticky: { accent: "#facc15", label: "STICKY", darkBg: "#fef08a", lightBg: "#fef08a" },
  markdown: { accent: "#60a5fa", label: "DOC", darkBg: "#0f172a", lightBg: "#ffffff" },
  checklist: { accent: "#34d399", label: "TASKS", darkBg: "#0f172a", lightBg: "#ffffff" },
  miniapp: { accent: "#a78bfa", label: "APP", darkBg: "#111827", lightBg: "#ffffff" },
  pdf: { accent: "#f87171", label: "PDF", darkBg: "#111827", lightBg: "#ffffff" },
  video: { accent: "#fb7185", label: "VIDEO", darkBg: "#111827", lightBg: "#ffffff" },
  image: { accent: "#fb923c", label: "IMAGE", darkBg: "#111827", lightBg: "#ffffff" },
  code: { accent: "#22c55e", label: "CODE", darkBg: "#0b1120", lightBg: "#f8fafc" },
  kanban: { accent: "#06b6d4", label: "KANBAN", darkBg: "#0f172a", lightBg: "#ffffff" },
  frame: { accent: "#94a3b8", label: "FRAME", darkBg: "#0f172a", lightBg: "#e2e8f0" },
  gantt: { accent: "#38bdf8", label: "GANTT", darkBg: "#0f172a", lightBg: "#f8fafc" },
  table: { accent: "#10b981", label: "TABLE", darkBg: "#0f172a", lightBg: "#ffffff" },
  chart: { accent: "#8b5cf6", label: "CHART", darkBg: "#0f172a", lightBg: "#f8fafc" },
  mindmap: { accent: "#ec4899", label: "MIND-MAP", darkBg: "#0f172a", lightBg: "#fdf2f8" },
  decision: { accent: "#f59e0b", label: "DECISION", darkBg: "#0f172a", lightBg: "#fffbeb" },
};

const TYPE_CODE_TO_NAME: Readonly<Record<number, string>> = {
  0: "sticky",
  1: "sticky",
  2: "markdown",
  3: "checklist",
  4: "miniapp",
  5: "pdf",
  6: "video",
  7: "code",
  8: "kanban",
  9: "frame",
  10: "gantt",
  11: "table",
  12: "chart",
  13: "mindmap",
  14: "decision",
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return false;
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}

function drawStaticTypePreview(
  ctx: CanvasRenderingContext2D,
  nodeType: string,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  zoom: number,
  accent: string,
  lightFill: boolean
): void {
  const pad = 10 * zoom;
  const innerX = sx + pad;
  const innerY = sy + Math.min(sh * 0.42, 38 * zoom);
  const innerW = sw - pad * 2;
  const innerH = sy + sh - innerY - pad;
  if (innerW < 24 || innerH < 14) return;

  const trackColor = lightFill ? "rgba(15,23,42,0.1)" : "rgba(148,163,184,0.2)";

  if (nodeType === "gantt") {
    const barCount = Math.min(4, Math.max(2, Math.floor(innerH / (14 * zoom))));
    const rowH = Math.min(10 * zoom, (innerH - (barCount - 1) * 4 * zoom) / barCount);
    const spans: readonly (readonly [number, number])[] = [
      [0.05, 0.48],
      [0.24, 0.46],
      [0.42, 0.5],
      [0.12, 0.35],
    ];
    for (let b = 0; b < barCount; b++) {
      const y = innerY + b * (rowH + 4 * zoom);
      const span = spans[b % spans.length] ?? [0.05, 0.48];
      const startPct = span[0];
      const widthPct = span[1];
      drawRoundedRect(ctx, innerX, y, innerW, rowH, Math.max(1.5, 3 * zoom));
      ctx.fillStyle = trackColor;
      ctx.fill();
      drawRoundedRect(ctx, innerX + innerW * startPct, y, innerW * widthPct, rowH, Math.max(1.5, 3 * zoom));
      ctx.fillStyle = b === 0 ? accent : b === 1 ? "#34d399" : "#a78bfa";
      ctx.fill();
    }
    return;
  }

  if (nodeType === "table") {
    const rows = 3;
    const cols = 3;
    const cellGap = 3 * zoom;
    const cw = (innerW - cellGap * (cols - 1)) / cols;
    const ch = Math.min(12 * zoom, (innerH - cellGap * (rows - 1)) / rows);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        drawRoundedRect(ctx, innerX + c * (cw + cellGap), innerY + r * (ch + cellGap), cw, ch, Math.max(1, 2 * zoom));
        ctx.fillStyle = r === 0 ? accent : trackColor;
        ctx.globalAlpha = r === 0 ? 0.55 : 1;
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    return;
  }

  if (nodeType === "chart") {
    const heights = [0.35, 0.62, 0.48, 0.88, 0.72];
    const gap = 4 * zoom;
    const bw = (innerW - gap * (heights.length - 1)) / heights.length;
    const maxH = Math.min(innerH, 52 * zoom);
    for (let i = 0; i < heights.length; i++) {
      const bh = Math.max(4 * zoom, maxH * heights[i]!);
      drawRoundedRect(ctx, innerX + i * (bw + gap), innerY + maxH - bh, bw, bh, Math.max(1, 2 * zoom));
      ctx.fillStyle = i === 3 ? accent : lightFill ? "rgba(139,92,246,0.45)" : "rgba(167,139,250,0.65)";
      ctx.fill();
    }
    return;
  }

  if (nodeType === "mindmap") {
    const rootW = Math.min(innerW * 0.36, 48 * zoom);
    const rootH = Math.min(innerH * 0.45, 16 * zoom);
    const rootY = innerY + (innerH - rootH) * 0.5;
    drawRoundedRect(ctx, innerX, rootY, rootW, rootH, rootH * 0.5);
    ctx.fillStyle = accent;
    ctx.fill();
    const bx = innerX + rootW + Math.min(12 * zoom, innerW * 0.12);
    const bw = Math.max(12, innerX + innerW - bx);
    const bh = Math.max(5 * zoom, Math.min(10 * zoom, innerH * 0.24));
    for (let i = 0; i < 3; i++) {
      const by = innerY + i * ((innerH - bh) / 2);
      drawRoundedRect(ctx, bx, by, bw, bh, bh * 0.5);
      ctx.fillStyle = trackColor;
      ctx.fill();
    }
    return;
  }

  if (nodeType === "decision") {
    const pillW = Math.min(innerW * 0.5, 62 * zoom);
    const pillH = Math.min(14 * zoom, innerH * 0.4);
    drawRoundedRect(ctx, innerX, innerY, pillW, pillH, pillH * 0.5);
    ctx.fillStyle = accent;
    ctx.fill();
    const rowY = innerY + pillH + 6 * zoom;
    const rowH = Math.max(4 * zoom, Math.min(8 * zoom, innerH * 0.22));
    if (rowY + rowH <= innerY + innerH) {
      drawRoundedRect(ctx, innerX, rowY, innerW * 0.82, rowH, Math.max(1, 2 * zoom));
      ctx.fillStyle = trackColor;
      ctx.fill();
    }
  }
}

/**
 * Draws all visible unselected nodes encoded in a stride-8 float buffer:
 * `[x, y, w, h, nodeTypeCode, colorHexInt, flags, indexOrZ]`.
 */
export function renderStaticNodesCanvas2d(
  ctx: CanvasRenderingContext2D,
  renderBuffer: Float32Array | readonly number[],
  options: Canvas2dStaticLayerOptions
): StaticLayerRenderStats {
  const {
    cameraX,
    cameraY,
    zoom,
    viewportWidth,
    viewportHeight,
    activeEditingNodeId = null,
    nodeMetaById,
    nodeIdsByIndex,
    lowPower = false,
    theme = "dark",
  } = options;

  let drawnCount = 0;
  let skippedActiveCount = 0;
  let culledCount = 0;

  const count = Math.floor(renderBuffer.length / RENDER_BUFFER_STRIDE);
  const safeZoom = Math.max(0.05, zoom);

  ctx.save();
  ctx.clearRect(0, 0, viewportWidth, viewportHeight);

  for (let i = 0; i < count; i++) {
    const base = i * RENDER_BUFFER_STRIDE;
    const worldX = renderBuffer[base] ?? 0;
    const worldY = renderBuffer[base + 1] ?? 0;
    const worldW = renderBuffer[base + 2] ?? 0;
    const worldH = renderBuffer[base + 3] ?? 0;
    const typeCode = renderBuffer[base + 4] ?? 0;
    const colorInt = renderBuffer[base + 5] ?? 0;
    const flags = renderBuffer[base + 6] ?? 0;

    const sx = (worldX - cameraX) * safeZoom;
    const sy = (worldY - cameraY) * safeZoom;
    const sw = worldW * safeZoom;
    const sh = worldH * safeZoom;

    if (sx + sw < 0 || sy + sh < 0 || sx > viewportWidth || sy > viewportHeight) {
      culledCount += 1;
      continue;
    }

    const nodeId = nodeIdsByIndex?.[i];
    if (nodeId && activeEditingNodeId && nodeId === activeEditingNodeId) {
      skippedActiveCount += 1;
      continue;
    }

    const meta = nodeId ? nodeMetaById?.get(nodeId) : undefined;
    const isSelected = meta?.selected ?? (flags & 1) !== 0;
    const isDimmed = meta?.dimmed ?? (flags & 2) !== 0;
    const resolvedType = meta?.type || TYPE_CODE_TO_NAME[typeCode] || "sticky";
    const visual = NODE_TYPE_VISUALS[resolvedType] ?? NODE_TYPE_VISUALS.sticky!;
    const isFrame = resolvedType === "frame" || typeCode === 9;

    const defaultBg = isFrame
      ? theme === "light"
        ? "#e2e8f0"
        : "#0f172a"
      : colorInt > 0
        ? `#${Math.floor(colorInt).toString(16).padStart(6, "0").slice(-6)}`
        : theme === "light"
          ? visual.lightBg
          : visual.darkBg;

    const fill = meta?.color && /^#[0-9a-f]{6}$/i.test(meta.color) ? meta.color : defaultBg;
    const lightFill = isLightHex(fill);

    ctx.globalAlpha = isDimmed ? 0.12 : 1;

    if (!lowPower && !isFrame && safeZoom > 0.35) {
      ctx.shadowColor = "rgba(0, 0, 0, 0.25)";
      ctx.shadowBlur = Math.min(18, 10 * safeZoom);
      ctx.shadowOffsetY = Math.min(6, 3 * safeZoom);
    } else {
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
    }

    drawRoundedRect(ctx, sx, sy, sw, sh, Math.max(2, (isFrame ? 14 : 10) * safeZoom));
    ctx.fillStyle = isFrame ? (theme === "light" ? "rgba(226,232,240,0.45)" : "rgba(15,23,42,0.5)") : fill;
    ctx.fill();

    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.lineWidth = isSelected ? 2.5 : isFrame ? 1.5 : 1.25;
    ctx.strokeStyle = isSelected
      ? "#38bdf8"
      : isFrame
        ? "rgba(148,163,184,0.4)"
        : resolvedType === "gantt" ||
            resolvedType === "table" ||
            resolvedType === "chart" ||
            resolvedType === "mindmap" ||
            resolvedType === "decision"
          ? visual.accent
          : lightFill
            ? "rgba(15,23,42,0.14)"
            : "rgba(148,163,184,0.25)";
    ctx.stroke();

    // Render crisp title & preview details only when legible (avoids subpixel blur overhead)
    if (!lowPower && safeZoom >= 0.4 && sw >= 64 && sh >= 36 && meta) {
      const pad = 10 * safeZoom;
      const titleSize = Math.max(9, Math.min(15, 13 * safeZoom));
      ctx.fillStyle = isFrame
        ? theme === "light"
          ? "#334155"
          : "#cbd5e1"
        : lightFill
          ? "#0f172a"
          : "#f1f5f9";
      ctx.font = `600 ${titleSize.toFixed(1)}px system-ui, -apple-system, sans-serif`;
      const heading = (meta.title || meta.text?.split("\n")[0] || visual.label).slice(0, 40);
      if (heading) {
        ctx.fillText(heading, sx + pad, sy + pad + titleSize, Math.max(10, sw - pad * 2));
      }

      if (
        !isFrame &&
        sh >= 68 &&
        (resolvedType === "gantt" ||
          resolvedType === "table" ||
          resolvedType === "chart" ||
          resolvedType === "mindmap" ||
          resolvedType === "decision")
      ) {
        drawStaticTypePreview(ctx, resolvedType, sx, sy, sw, sh, safeZoom, visual.accent, lightFill);
        if (meta.badge) {
          const badgeSize = Math.max(8, Math.min(10, 9.5 * safeZoom));
          ctx.font = `600 ${badgeSize.toFixed(1)}px system-ui, -apple-system, sans-serif`;
          ctx.fillStyle = visual.accent;
          ctx.fillText(meta.badge.slice(0, 18), sx + pad, sy + sh - pad * 0.65, Math.max(10, sw - pad * 2));
        }
      } else if (!isFrame && sh >= 72 && meta.text && meta.text !== heading) {
        const bodySize = Math.max(8, Math.min(13, 11.5 * safeZoom));
        ctx.font = `400 ${bodySize.toFixed(1)}px system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = lightFill ? "rgba(15,23,42,0.78)" : "rgba(226,232,240,0.82)";
        const preview = meta.text.replace(/\s+/g, " ").trim().slice(0, 80);
        if (preview) {
          ctx.fillText(preview, sx + pad, sy + pad + titleSize + bodySize + 6 * safeZoom, Math.max(10, sw - pad * 2));
        }
      }
    }

    drawnCount += 1;
  }

  ctx.restore();
  return { drawnCount, skippedActiveCount, culledCount };
}
