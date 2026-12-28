/**
 * Zero-dependency Presentation Frame exporter producing:
 * 1. Printable multi-page HTML deck (`@page { size: landscape; }`) for crisp PDF export.
 * 2. Vector SVG slide bundle + JSON deck manifest (`exportFramesToSlideSvgBundle`).
 *
 * Strictly escapes all text content before embedding into HTML or SVG markup.
 */

export interface ExportableFrame {
  id: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  order?: number;
  aspectRatio?: "16:9" | "4:3" | "free";
  color?: string;
}

export interface ExportableNode {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  title?: string;
  color?: string;
  text?: string;
  markdown?: string;
  code?: string;
  caption?: string;
}

export interface SlideSvgEntry {
  slideNumber: number;
  frameId: string;
  title: string;
  svg: string;
  nodeCount: number;
}

export interface SlideSvgBundle {
  manifest: {
    version: 1;
    exportedAt: string;
    slideCount: number;
    slides: Array<{
      slideNumber: number;
      frameId: string;
      title: string;
      width: number;
      height: number;
      nodeCount: number;
    }>;
  };
  slides: SlideSvgEntry[];
}

function escapeXml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeColor(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-f]{3,8}$/i.test(trimmed)) return trimmed;
  return fallback;
}

function nodeBodyText(node: ExportableNode): string {
  if (typeof node.text === "string" && node.text.trim()) return node.text.trim();
  if (typeof node.markdown === "string" && node.markdown.trim()) return node.markdown.trim();
  if (typeof node.code === "string" && node.code.trim()) return node.code.trim();
  if (typeof node.caption === "string" && node.caption.trim()) return node.caption.trim();
  return "";
}

function sortFrames(frames: readonly ExportableFrame[]): ExportableFrame[] {
  return frames.slice().sort((a, b) => {
    const orderDiff = (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER);
    if (orderDiff !== 0) return orderDiff;
    return a.x - b.x || a.y - b.y;
  });
}

function nodesInsideFrame(
  frame: ExportableFrame,
  nodes: readonly ExportableNode[]
): ExportableNode[] {
  const fRight = frame.x + frame.width;
  const fBottom = frame.y + frame.height;
  return nodes.filter((node) => {
    if (node.id === frame.id || node.type === "frame") return false;
    const cx = node.x + node.width / 2;
    const cy = node.y + node.height / 2;
    return cx >= frame.x && cx <= fRight && cy >= frame.y && cy <= fBottom;
  });
}

function wrapSvgLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (lines.length >= maxLines) break;
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word.slice(0, maxChars);
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

/**
 * Generates a vector SVG slide bundle + JSON manifest for Presentation Frames.
 */
export function exportFramesToSlideSvgBundle(
  frames: readonly ExportableFrame[],
  nodes: readonly ExportableNode[]
): SlideSvgBundle {
  const ordered = sortFrames(frames);
  const slides: SlideSvgEntry[] = [];
  const manifestSlides: SlideSvgBundle["manifest"]["slides"] = [];

  for (let i = 0; i < ordered.length; i++) {
    const frame = ordered[i]!;
    const slideW = 1280;
    const slideH = frame.aspectRatio === "4:3" ? 960 : 720;
    const scaleX = slideW / Math.max(1, frame.width);
    const scaleY = slideH / Math.max(1, frame.height);
    const scale = Math.min(scaleX, scaleY);
    const offsetX = (slideW - frame.width * scale) / 2;
    const offsetY = (slideH - frame.height * scale) / 2;

    const children = nodesInsideFrame(frame, nodes);
    const bg = safeColor(frame.color, "#0f172a");
    const title = frame.title || `Slide ${i + 1}`;

    const rects = children
      .map((node) => {
        const nx = (offsetX + (node.x - frame.x) * scale).toFixed(1);
        const ny = (offsetY + (node.y - frame.y) * scale).toFixed(1);
        const nw = Math.max(60, node.width * scale);
        const nh = Math.max(40, node.height * scale);
        const fill = safeColor(node.color, node.type === "sticky" ? "#fef08a" : "#1e293b");
        const isLightFill = /^#(fe|fd|fb|ff|bb|ba|dd|e2|86|a5|93)/i.test(fill);
        const textColor = isLightFill ? "#0f172a" : "#f1f5f9";
        const heading = escapeXml((node.title || node.type).slice(0, 48));
        const body = nodeBodyText(node);
        const maxChars = Math.max(12, Math.floor((nw - 24) / 7.5));
        const maxLines = Math.max(1, Math.min(6, Math.floor((nh - 42) / 18)));
        const lines = wrapSvgLines(body, maxChars, maxLines);

        const tspans = lines
          .map(
            (line, lineIdx) =>
              `<tspan x="${(Number(nx) + 12).toFixed(1)}" dy="${lineIdx === 0 ? 20 : 16}">${escapeXml(line)}</tspan>`
          )
          .join("");

        return `<g>
  <rect x="${nx}" y="${ny}" width="${nw.toFixed(1)}" height="${nh.toFixed(1)}" rx="10" fill="${fill}" stroke="rgba(148,163,184,0.35)" stroke-width="1.5" />
  <text x="${(Number(nx) + 12).toFixed(1)}" y="${(Number(ny) + 22).toFixed(1)}" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="700" fill="${textColor}">${heading}</text>
  ${tspans ? `<text x="${(Number(nx) + 12).toFixed(1)}" y="${(Number(ny) + 26).toFixed(1)}" font-family="system-ui, -apple-system, sans-serif" font-size="11.5" fill="${textColor}" opacity="0.9">${tspans}</text>` : ""}
</g>`;
      })
      .join("\n");

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${slideW} ${slideH}" width="${slideW}" height="${slideH}" role="img" aria-label="${escapeXml(title)}">
  <rect width="${slideW}" height="${slideH}" fill="${bg}" />
  <text x="36" y="42" font-family="system-ui, -apple-system, sans-serif" font-size="20" font-weight="700" fill="#f8fafc">${escapeXml(title)}</text>
  <text x="${slideW - 36}" y="${slideH - 22}" text-anchor="end" font-family="system-ui, -apple-system, sans-serif" font-size="12" fill="#94a3b8">${i + 1} / ${ordered.length} · VeloCanvas</text>
  ${rects}
</svg>`;

    slides.push({
      slideNumber: i + 1,
      frameId: frame.id,
      title,
      svg,
      nodeCount: children.length,
    });
    manifestSlides.push({
      slideNumber: i + 1,
      frameId: frame.id,
      title,
      width: slideW,
      height: slideH,
      nodeCount: children.length,
    });
  }

  return {
    manifest: {
      version: 1,
      exportedAt: new Date().toISOString(),
      slideCount: slides.length,
      slides: manifestSlides,
    },
    slides,
  };
}

/**
 * Generates a self-contained printable multi-page HTML deck suitable for
 * browser "Save as PDF" export with zero external assets or scripts.
 */
export function exportFramesToPrintableDeckHtml(
  frames: readonly ExportableFrame[],
  nodes: readonly ExportableNode[],
  deckTitle: string = "VeloCanvas Presentation"
): string {
  const bundle = exportFramesToSlideSvgBundle(frames, nodes);
  const safeDeckTitle = escapeXml(deckTitle);

  const pages = bundle.slides
    .map(
      (slide) => `<section class="slide" aria-label="Slide ${slide.slideNumber}: ${escapeXml(slide.title)}">
  ${slide.svg}
</section>`
    )
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${safeDeckTitle}</title>
<style>
  @page { size: landscape; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 16px; background: #020617; color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; }
  .slide { width: 100%; max-width: 1280px; margin: 0 auto 24px; border-radius: 12px; overflow: hidden; box-shadow: 0 20px 50px rgba(0,0,0,0.45); page-break-after: always; break-after: page; }
  .slide:last-child { margin-bottom: 0; page-break-after: auto; break-after: auto; }
  .slide svg { display: block; width: 100%; height: auto; }
  @media print {
    body { padding: 0; background: #0f172a; }
    .slide { max-width: none; margin: 0; border-radius: 0; box-shadow: none; }
  }
</style>
</head>
<body>
${pages}
</body>
</html>`;
}
