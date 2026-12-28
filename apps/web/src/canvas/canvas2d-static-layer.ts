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
    const isFrame = meta?.type === "frame" || typeCode === 8;

    const defaultBg = isFrame
      ? theme === "light"
        ? "#e2e8f0"
        : "#0f172a"
      : colorInt > 0
        ? `#${Math.floor(colorInt).toString(16).padStart(6, "0").slice(-6)}`
        : typeCode === 0
          ? "#fef08a"
          : theme === "light"
            ? "#ffffff"
            : "#1e293b";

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
    ctx.lineWidth = isSelected ? 2.5 : isFrame ? 1.5 : 1;
    ctx.strokeStyle = isSelected
      ? "#38bdf8"
      : isFrame
        ? "rgba(148,163,184,0.4)"
        : lightFill
          ? "rgba(15,23,42,0.14)"
          : "rgba(148,163,184,0.25)";
    ctx.stroke();

    // Render crisp title & first line only when legible (avoids subpixel blur overhead)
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
      const heading = (meta.title || meta.text?.split("\n")[0] || "").slice(0, 40);
      if (heading) {
        ctx.fillText(heading, sx + pad, sy + pad + titleSize, Math.max(10, sw - pad * 2));
      }

      if (!isFrame && sh >= 72 && meta.text && meta.text !== heading) {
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
