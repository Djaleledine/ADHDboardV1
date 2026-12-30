"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CanvasEdge,
  CanvasNode,
  CanvasStroke,
  ChartKind,
  ChartNodeData,
  ChecklistItem,
  CodeCellNodeData,
  ContentAddressedBlobStore,
  DecisionNodeData,
  DecisionStatus,
  FrameNodeData,
  GanttNodeData,
  ImageCommentMarker,
  ImageNodeData,
  KanbanCard,
  KanbanNodeData,
  MindMapNodeData,
  MiniAppNodeData,
  PdfNodeData,
  SliderParam,
  TableNodeData,
  TaskPriority,
  VideoBookmark,
  VideoNodeData,
} from "@velocanvas/sync";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CalendarRange,
  Camera,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileCode2,
  FileText,
  Film,
  Frame,
  GitBranch,
  Image as ImageIcon,
  Kanban,
  Layers,
  LayoutGrid,
  List,
  Maximize2,
  Mic,
  MicOff,
  Move,
  Palette,
  Pause,
  Pencil,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Scale,
  Search,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Table2,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { autoArrangeGrid, getAnchorPoint } from "../../canvas/organize";
import { useTransfer } from "../dataflow/TransferContext";
import { MobileBottomSheet } from "./MobileBottomSheet";

export type MobileRichAddKind =
  | "kanban"
  | "calculator"
  | "frame"
  | "image"
  | "voice"
  | "gantt"
  | "table"
  | "chart"
  | "mindmap"
  | "decision"
  | "slider";

export interface MobileRichAddPayload {
  title?: string;
  text?: string;
  src?: string;
  blobHash?: string;
  fileName?: string;
  naturalWidth?: number;
  naturalHeight?: number;
}

export interface MobileBoardCanvasProps {
  nodes: CanvasNode[];
  edges?: CanvasEdge[];
  strokes?: CanvasStroke[];
  blobStore?: ContentAddressedBlobStore;
  roomId?: string;
  readOnly?: boolean;
  onSelectNode?: (node: CanvasNode) => void;
  onPatchNode?: (id: string, patch: Partial<CanvasNode>) => void;
  onQuickAdd?: (kind: "sticky" | "checklist" | "markdown", worldX: number, worldY: number) => void;
  onAddRichNode?: (
    kind: MobileRichAddKind,
    worldX: number,
    worldY: number,
    payload?: MobileRichAddPayload,
  ) => void;
  onDeleteNode?: (id: string) => void;
  onDuplicateNode?: (id: string) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onAutoOrganize?: () => void;
  onAutoArrange?: () => void;
}

interface Camera {
  x: number;
  y: number;
  zoom: number;
}

interface ThemePalette {
  canvasBg: string;
  dot: string;
  surface: string;
  surfaceElevated: string;
  surfacePopover: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  accent: string;
  accentContrast: string;
  success: string;
  warning: string;
  danger: string;
  isLight: boolean;
  isLowPower: boolean;
}

interface ImageCacheEntry {
  status: "loading" | "ready" | "error";
  img?: HTMLImageElement;
  objectUrl?: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const DEFAULT_PALETTE: ThemePalette = {
  canvasBg: "#0b0f19",
  dot: "rgba(148,163,184,0.22)",
  surface: "#0f172a",
  surfaceElevated: "#162036",
  surfacePopover: "rgba(15,23,42,0.97)",
  border: "rgba(51,65,85,0.72)",
  borderStrong: "rgba(71,85,105,0.9)",
  text: "#f8fafc",
  textMuted: "#94a3b8",
  accent: "#38bdf8",
  accentContrast: "#082f49",
  success: "#34d399",
  warning: "#fbbf24",
  danger: "#f87171",
  isLight: false,
  isLowPower: false,
};

const STICKY_SWATCHES = [
  "#fde047",
  "#38bdf8",
  "#34d399",
  "#fb7185",
  "#a78bfa",
  "#fb923c",
] as const;

const FRAME_SWATCHES = [
  "#38bdf8",
  "#1e293b",
  "#a78bfa",
  "#34d399",
  "#fbbf24",
  "#fb7185",
] as const;

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2.5;
const MAX_IMAGE_DIM = 1280;
const WEBP_QUALITY = 0.8;

const EMPTY_EDGES: CanvasEdge[] = [];
const EMPTY_STROKES: CanvasStroke[] = [];

function readThemePalette(): ThemePalette {
  if (typeof window === "undefined") return DEFAULT_PALETTE;
  const root = document.documentElement;
  const styles = window.getComputedStyle(root);
  const tok = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
  return {
    canvasBg: tok("--vc-canvas-bg", DEFAULT_PALETTE.canvasBg),
    dot: tok("--vc-dot", DEFAULT_PALETTE.dot),
    surface: tok("--vc-surface", DEFAULT_PALETTE.surface),
    surfaceElevated: tok("--vc-surface-elevated", DEFAULT_PALETTE.surfaceElevated),
    surfacePopover: tok("--vc-surface-popover", DEFAULT_PALETTE.surfacePopover),
    border: tok("--vc-border", DEFAULT_PALETTE.border),
    borderStrong: tok("--vc-border-strong", DEFAULT_PALETTE.borderStrong),
    text: tok("--vc-text", DEFAULT_PALETTE.text),
    textMuted: tok("--vc-text-muted", DEFAULT_PALETTE.textMuted),
    accent: tok("--vc-accent", DEFAULT_PALETTE.accent),
    accentContrast: tok("--vc-accent-contrast", DEFAULT_PALETTE.accentContrast),
    success: tok("--vc-success", DEFAULT_PALETTE.success),
    warning: tok("--vc-warning", DEFAULT_PALETTE.warning),
    danger: tok("--vc-danger", DEFAULT_PALETTE.danger),
    isLight: root.classList.contains("light"),
    isLowPower: root.classList.contains("low-power"),
  };
}

function foldForSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss")
    .replace(/œ/gi, "oe")
    .replace(/æ/gi, "ae")
    .toLowerCase();
}

function isSafeImageSrc(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("blob:") || trimmed.startsWith("/")) return trimmed;
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function parseHexRgb(hex: string): [number, number, number] | null {
  const cleaned = hex.trim().replace(/^#/, "");
  if (cleaned.length === 3) {
    const r = Number.parseInt(cleaned[0]! + cleaned[0]!, 16);
    const g = Number.parseInt(cleaned[1]! + cleaned[1]!, 16);
    const b = Number.parseInt(cleaned[2]! + cleaned[2]!, 16);
    return Number.isFinite(r + g + b) ? [r, g, b] : null;
  }
  if (cleaned.length === 6) {
    const r = Number.parseInt(cleaned.slice(0, 2), 16);
    const g = Number.parseInt(cleaned.slice(2, 4), 16);
    const b = Number.parseInt(cleaned.slice(4, 6), 16);
    return Number.isFinite(r + g + b) ? [r, g, b] : null;
  }
  return null;
}

function rgbaWithAlpha(color: string, alpha: number, fallback: string): string {
  const rgb = parseHexRgb(color);
  if (!rgb) return fallback;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

function isBrightHex(color: string): boolean {
  const rgb = parseHexRgb(color);
  if (!rgb) return false;
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.42;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  raw: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  if (!raw || maxWidth <= 8 || maxLines <= 0) return [];
  const paragraphs = raw.split(/\r?\n/);
  const lines: string[] = [];

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx += 1) {
    const para = paragraphs[pIdx]!.trim();
    if (!para) {
      if (lines.length < maxLines && lines.length > 0) lines.push("");
      continue;
    }
    const words = para.split(/\s+/);
    let current = "";
    for (let wIdx = 0; wIdx < words.length; wIdx += 1) {
      const word = words[wIdx]!;
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth || !current) {
        current = candidate;
      } else {
        lines.push(current);
        if (lines.length >= maxLines) {
          const last = lines[maxLines - 1]!;
          lines[maxLines - 1] = truncateText(ctx, `${last}…`, maxWidth);
          return lines;
        }
        current = word;
      }
    }
    if (current) {
      lines.push(current);
      if (lines.length >= maxLines) {
        if (pIdx < paragraphs.length - 1) {
          lines[maxLines - 1] = truncateText(ctx, `${lines[maxLines - 1]!}…`, maxWidth);
        }
        return lines;
      }
    }
  }
  return lines;
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** Pure recursive-descent arithmetic evaluator (no eval / new Function). */
function evalSafeMath(raw: string): string {
  const sanitized = raw.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").trim();
  if (!sanitized) return "0";
  let pos = 0;

  const skipSpaces = () => {
    while (pos < sanitized.length && /\s/.test(sanitized[pos]!)) pos += 1;
  };

  const parseNumber = (): number => {
    skipSpaces();
    const start = pos;
    if (sanitized[pos] === "+" || sanitized[pos] === "-") pos += 1;
    let hasDigit = false;
    while (pos < sanitized.length && /[0-9.]/.test(sanitized[pos]!)) {
      if (/[0-9]/.test(sanitized[pos]!)) hasDigit = true;
      pos += 1;
    }
    if (!hasDigit) throw new Error("Expected number");
    const num = Number.parseFloat(sanitized.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error("Invalid number");
    return num;
  };

  const parseFactor = (): number => {
    skipSpaces();
    if (sanitized[pos] === "(") {
      pos += 1;
      const val = parseExpr();
      skipSpaces();
      if (sanitized[pos] !== ")") throw new Error("Unclosed parenthesis");
      pos += 1;
      return val;
    }
    if (sanitized[pos] === "-" && sanitized[pos + 1] === "(") {
      pos += 1;
      return -parseFactor();
    }
    return parseNumber();
  };

  const parseTerm = (): number => {
    let left = parseFactor();
    while (true) {
      skipSpaces();
      const op = sanitized[pos];
      if (op === "*" || op === "/" || op === "%") {
        pos += 1;
        const right = parseFactor();
        if (op === "*") left *= right;
        else if (op === "/") {
          if (right === 0) throw new Error("Div by 0");
          left /= right;
        } else {
          left %= right;
        }
      } else {
        break;
      }
    }
    return left;
  };

  const parseExpr = (): number => {
    let left = parseTerm();
    while (true) {
      skipSpaces();
      const op = sanitized[pos];
      if (op === "+" || op === "-") {
        pos += 1;
        const right = parseTerm();
        left = op === "+" ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  };

  try {
    const val = parseExpr();
    skipSpaces();
    if (pos !== sanitized.length || !Number.isFinite(val)) return "Err";
    return Number.isInteger(val) ? String(val) : String(Math.round(val * 10000) / 10000);
  } catch {
    return "Err";
  }
}

function getNodePreviewText(node: CanvasNode): string {
  switch (node.type) {
    case "sticky":
      return node.text;
    case "markdown":
      return node.markdown;
    case "checklist":
      return node.items.map((item) => `${item.done ? "✓" : "○"} ${item.text}`).join(" · ");
    case "kanban":
      return node.columns.map((col) => `${col.title} (${col.cards.length})`).join(" · ");
    case "code":
      return `${node.language}: ${node.code.slice(0, 120)}`;
    case "pdf":
      return `${node.fileName} (${node.currentPage}/${node.pageCount}) ${node.extractedText ?? ""}`;
    case "video":
      return `${node.fileName} (${node.bookmarks.length} bookmarks)`;
    case "image":
      return node.caption || node.fileName || "Photo card";
    case "miniapp": {
      const state = node.state ?? {};
      if (node.appKind === "calculator") return `${String(state.result ?? "0")}`;
      if (node.appKind === "counter") return `${Number(state.count ?? 0)} / ${Number(state.target ?? 10)}`;
      if (node.appKind === "timer") return formatDuration(Number(state.durationSec ?? 1500));
      if (node.appKind === "slider") {
        const params = Array.isArray(state.params) ? (state.params as SliderParam[]) : [];
        return params.length > 0
          ? params.map((p) => `${p.name}=${p.value}${p.unit ? ` ${p.unit}` : ""}`).join(" · ")
          : "No parameters yet";
      }
      return node.appKind;
    }
    case "gantt": {
      const avg =
        node.tasks.length > 0
          ? Math.round(node.tasks.reduce((acc, t) => acc + t.progress, 0) / node.tasks.length)
          : 0;
      return `${node.tasks.length} tasks · ${avg}% avg`;
    }
    case "table":
      return `${node.columns.length} cols · ${node.rows.length} rows`;
    case "chart": {
      const last = node.series[node.series.length - 1];
      return `${node.chartKind.toUpperCase()} · ${last ? `${last.label}: ${last.value}${node.unit ?? ""}` : "No data"}`;
    }
    case "mindmap":
      return `${node.branches.length} branches · ${node.layout}`;
    case "decision":
      return `${node.status.toUpperCase()} · ${node.options.length} options${node.owner ? ` · ${node.owner}` : ""}`;
    case "frame":
      return `Frame ${node.order + 1} · ${node.aspectRatio}`;
  }
}

function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, -size * 0.55);
  ctx.lineTo(-size * 0.78, 0);
  ctx.lineTo(-size, size * 0.55);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function renderInlineMarkdown(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--vc-text)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-[var(--vc-surface-elevated)] px-1 py-0.5 font-mono text-[0.9em] text-[var(--vc-accent)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function SafeMarkdownView({ markdown }: { markdown: string }) {
  const lines = markdown.split(/\r?\n/);
  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-[var(--vc-text)]">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1.5" />;
        if (trimmed.startsWith("### ")) {
          return (
            <h4 key={idx} className="text-xs font-bold text-[var(--vc-text)]">
              {renderInlineMarkdown(trimmed.slice(4))}
            </h4>
          );
        }
        if (trimmed.startsWith("## ")) {
          return (
            <h3 key={idx} className="text-sm font-bold text-[var(--vc-text)]">
              {renderInlineMarkdown(trimmed.slice(3))}
            </h3>
          );
        }
        if (trimmed.startsWith("# ")) {
          return (
            <h2 key={idx} className="text-base font-bold text-[var(--vc-text)]">
              {renderInlineMarkdown(trimmed.slice(2))}
            </h2>
          );
        }
        if (trimmed.startsWith("> ")) {
          return (
            <blockquote
              key={idx}
              className="border-l-2 border-[var(--vc-accent)] pl-2.5 italic text-[var(--vc-text-muted)]"
            >
              {renderInlineMarkdown(trimmed.slice(2))}
            </blockquote>
          );
        }
        const taskMatch = trimmed.match(/^[-*]\s+\[([ xX])\]\s+(.*)$/);
        if (taskMatch) {
          const checked = taskMatch[1]!.toLowerCase() === "x";
          return (
            <div key={idx} className="flex items-start gap-2">
              <span
                className={`mt-0.5 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border text-[9px] ${
                  checked
                    ? "border-[var(--vc-success)] bg-[var(--vc-success)] text-white"
                    : "border-[var(--vc-border-strong)]"
                }`}
                aria-hidden="true"
              >
                {checked ? "✓" : ""}
              </span>
              <span className={checked ? "line-through text-[var(--vc-text-muted)]" : ""}>
                {renderInlineMarkdown(taskMatch[2]!)}
              </span>
            </div>
          );
        }
        if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--vc-accent)]" aria-hidden="true" />
              <span>{renderInlineMarkdown(trimmed.slice(2))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineMarkdown(trimmed)}</p>;
      })}
    </div>
  );
}

async function resizeFileToWebpBlob(file: File): Promise<{
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Failed to decode photo"));
      el.src = objectUrl;
    });
    const maxSide = Math.max(img.naturalWidth || 1, img.naturalHeight || 1);
    const scale = maxSide > MAX_IMAGE_DIM ? MAX_IMAGE_DIM / maxSide : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error("Failed to encode image"));
        },
        "image/webp",
        WEBP_QUALITY,
      );
    });
    const dataUrl = canvas.toDataURL("image/webp", WEBP_QUALITY);
    return {
      blob,
      dataUrl: dataUrl.startsWith("data:image/webp") ? dataUrl : canvas.toDataURL("image/jpeg", WEBP_QUALITY),
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function ResolvedCardImage({
  node,
  blobStore,
  className = "",
}: {
  node: ImageNodeData;
  blobStore?: ContentAddressedBlobStore;
  className?: string;
}) {
  const [url, setUrl] = useState<string | null>(() => isSafeImageSrc(node.src));

  useEffect(() => {
    let active = true;
    let createdObjectUrl: string | null = null;
    const safeInline = isSafeImageSrc(node.src);
    if (safeInline) {
      setUrl(safeInline);
      return;
    }
    if (node.blobHash && blobStore) {
      void blobStore.getObjectUrl(node.blobHash).then((resolved) => {
        if (!active) {
          if (resolved) URL.revokeObjectURL(resolved);
          return;
        }
        createdObjectUrl = resolved;
        setUrl(resolved);
      });
    } else {
      setUrl(null);
    }
    return () => {
      active = false;
      if (createdObjectUrl) URL.revokeObjectURL(createdObjectUrl);
    };
  }, [blobStore, node.blobHash, node.src]);

  if (!url) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 rounded-[var(--vc-radius-md)] border border-dashed border-[var(--vc-border-strong)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text-muted)] ${className}`}
      >
        <ImageIcon className="h-6 w-6 opacity-70" aria-hidden="true" />
        <span className="text-[11px]">{node.caption || node.fileName || "No photo attached"}</span>
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={node.caption || node.title || node.fileName || "Board photo"}
      className={`rounded-[var(--vc-radius-md)] object-cover bg-[var(--vc-surface-elevated)] ${className}`}
    />
  );
}

/**
 * High-fidelity mobile Canvas2D spatial board renderer:
 * - ResizeObserver + dynamic viewport (`100dvh`) DPR scaling
 * - Auto-fit camera on first data load (`0 -> N > 0`) or `roomId` change
 * - Cached `--vc-*` theme palette (updated via MutationObserver, zero getComputedStyle in draw loop)
 * - Renders all 10 node types + edges/arrows + freehand ink + decoded image thumbnails
 * - 1-finger momentum pan, 2-finger pinch-zoom, tap-to-select pill bar, drag-selected card, double-tap Edit
 * - 3-way view switcher: Canvas · Cards · Frames
 * - Rich editable MobileBottomSheet for all 10 node types
 * - Container-centered Quick-Add FAB (+ Camera Photo, Voice Brain-Dump, Kanban, Calc, Frame)
 */
export function MobileBoardCanvas({
  nodes,
  edges = EMPTY_EDGES,
  strokes = EMPTY_STROKES,
  blobStore,
  roomId,
  readOnly = false,
  onSelectNode,
  onPatchNode,
  onQuickAdd,
  onAddRichNode,
  onDeleteNode,
  onDuplicateNode,
  onUndo,
  onRedo,
  onAutoOrganize,
  onAutoArrange,
}: MobileBoardCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [viewMode, setViewMode] = useState<"canvas" | "cards" | "frames">("canvas");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [moveHintActive, setMoveHintActive] = useState(false);
  const [quickAddPos, setQuickAddPos] = useState<{ x: number; y: number } | null>(null);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceText, setVoiceText] = useState("");
  const [voiceRecording, setVoiceRecording] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [markdownPreviewMode, setMarkdownPreviewMode] = useState(false);
  const [activeKanbanColIdx, setActiveKanbanColIdx] = useState(0);
  const [newTaskText, setNewTaskText] = useState("");
  const [newKanbanCardText, setNewKanbanCardText] = useState("");
  const [newMarkerText, setNewMarkerText] = useState("");
  const [newBookmarkText, setNewBookmarkText] = useState("");
  const [newTagText, setNewTagText] = useState("");
  const [newGanttTitle, setNewGanttTitle] = useState("");
  const [newChartLabel, setNewChartLabel] = useState("");
  const [newChartValue, setNewChartValue] = useState("");
  const [newBranchText, setNewBranchText] = useState("");
  const [newOptionTitle, setNewOptionTitle] = useState("");
  const [newSliderName, setNewSliderName] = useState("");
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerRemainingSec, setTimerRemainingSec] = useState<number | null>(null);

  const { openSendViaArrow, getNodeErrors, updateVariable } = useTransfer();

  const openSendForNode = useCallback(
    (node: CanvasNode) => {
      if (readOnly) return;
      if (node.type === "gantt") {
        const avg =
          node.tasks.length > 0
            ? Math.round(node.tasks.reduce((sum, t) => sum + t.progress, 0) / node.tasks.length)
            : 0;
        openSendViaArrow({
          nodeId: node.id,
          nodeType: "gantt",
          kind: "whole-card",
          label: node.title || "Gantt Timeline",
          rawValue: node.tasks,
          numericValue: avg,
          suggestedVarName: "gantt_progress",
        });
        return;
      }
      if (node.type === "chart") {
        const last = node.series[node.series.length - 1];
        openSendViaArrow({
          nodeId: node.id,
          nodeType: "chart",
          kind: "number",
          label: node.title || "Chart",
          rawValue: last?.value ?? 0,
          numericValue: last?.value ?? 0,
          suggestedVarName: last?.variableName || "chart_value",
        });
        return;
      }
      if (node.type === "checklist") {
        const pct =
          node.items.length > 0
            ? Math.round((node.items.filter((i) => i.done).length / node.items.length) * 100)
            : 0;
        openSendViaArrow({
          nodeId: node.id,
          nodeType: "checklist",
          kind: "number",
          label: node.title || "Checklist",
          rawValue: pct,
          numericValue: pct,
          suggestedVarName: "progress_pct",
        });
        return;
      }
      if (node.type === "miniapp") {
        const st = node.state ?? {};
        const numVal =
          node.appKind === "counter"
            ? Number(st.count ?? 0)
            : node.appKind === "calculator"
              ? Number(st.result ?? 0) || 0
              : node.appKind === "slider" && Array.isArray(st.params)
                ? Number((st.params[0] as SliderParam | undefined)?.value ?? 0)
                : Number(st.durationSec ?? 0);
        openSendViaArrow({
          nodeId: node.id,
          nodeType: "miniapp",
          kind: node.appKind === "slider" ? "variable" : "number",
          label: node.title || node.appKind,
          rawValue: numVal,
          numericValue: Number.isFinite(numVal) ? numVal : 0,
          suggestedVarName:
            node.appKind === "slider" && Array.isArray(st.params)
              ? (st.params[0] as SliderParam | undefined)?.name || "param"
              : node.appKind,
        });
        return;
      }
      openSendViaArrow({
        nodeId: node.id,
        nodeType: node.type,
        kind: "whole-card",
        label: node.title || node.type,
        rawValue: getNodePreviewText(node),
      });
    },
    [openSendViaArrow, readOnly],
  );

  const cameraRef = useRef<Camera>({ x: 40, y: 40, zoom: 0.85 });
  const paletteRef = useRef<ThemePalette>(DEFAULT_PALETTE);
  const imageCacheRef = useRef(new Map<string, ImageCacheEntry>());
  const velocityRef = useRef({ vx: 0, vy: 0 });
  const inertiaRafRef = useRef(0);
  const fitRafRef = useRef(0);
  const drawRef = useRef<() => void>(() => {});
  const autoFittedKeyRef = useRef<string | null>(null);
  const lastNodeCountRef = useRef<number>(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);

  // Local optimistic drag position so moving a selected card renders at 60 FPS before Yjs echo
  const dragNodeRef = useRef<{
    id: string;
    startWorldX: number;
    startWorldY: number;
    originX: number;
    originY: number;
    currentX: number;
    currentY: number;
    lastSyncAt: number;
  } | null>(null);

  const pointersRef = useRef(new Map<number, { x: number; y: number; startX: number; startY: number }>());
  const gestureStartTimeRef = useRef(0);
  const maxPointersRef = useRef(0);
  const movedDuringGestureRef = useRef(false);
  const lastMoveTimeRef = useRef(0);
  const lastPinchRef = useRef<{ dist: number; cx: number; cy: number } | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapRef = useRef<{ id: string; time: number } | null>(null);

  const flashToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 1900);
  }, []);

  const filteredNodes = useMemo(() => {
    const q = foldForSearch(searchQuery.trim());
    if (!q) return nodes;
    const terms = q.split(/\s+/).filter(Boolean);
    return nodes
      .map((node) => {
        const haystack = foldForSearch(
          `${node.title} ${node.type} ${getNodePreviewText(node)} ${node.tags.join(" ")}`,
        );
        let score = 0;
        for (const term of terms) {
          if (haystack.includes(term)) score += 1;
        }
        return { node, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.node);
  }, [nodes, searchQuery]);

  const frameNodes = useMemo(
    () =>
      nodes
        .filter((n): n is FrameNodeData => n.type === "frame")
        .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title)),
    [nodes],
  );

  const selectedNode = useMemo(
    () => (selectedNodeId ? nodes.find((n) => n.id === selectedNodeId) ?? null : null),
    [nodes, selectedNodeId],
  );

  const editingNode = useMemo(
    () => (editingNodeId ? nodes.find((n) => n.id === editingNodeId) ?? null : null),
    [editingNodeId, nodes],
  );

  useEffect(() => {
    if (selectedNodeId && !nodes.some((n) => n.id === selectedNodeId)) {
      setSelectedNodeId(null);
      setShowColorPicker(false);
    }
    if (editingNodeId && !nodes.some((n) => n.id === editingNodeId)) {
      setEditingNodeId(null);
    }
  }, [editingNodeId, nodes, selectedNodeId]);

  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  useEffect(() => {
    setMarkdownPreviewMode(false);
    setActiveKanbanColIdx(0);
    setNewTaskText("");
    setNewKanbanCardText("");
    setNewMarkerText("");
    setNewBookmarkText("");
    setNewTagText("");
    setTimerRunning(false);
    const current = editingNodeId ? nodesRef.current.find((n) => n.id === editingNodeId) : null;
    if (current && current.type === "miniapp" && current.appKind === "timer") {
      setTimerRemainingSec(Number(current.state.durationSec ?? 1500));
    } else {
      setTimerRemainingSec(null);
    }
  }, [editingNodeId]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerRemainingSec((prev) => {
        if (prev === null || prev <= 1) {
          setTimerRunning(false);
          flashToast("Timer complete!");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [flashToast, timerRunning]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    setVoiceSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
  }, []);

  // Cache --vc-* CSS variables ONCE on mount + MutationObserver on <html> class
  useEffect(() => {
    if (typeof window === "undefined") return;
    paletteRef.current = readThemePalette();
    drawRef.current();
    const observer = new MutationObserver(() => {
      paletteRef.current = readThemePalette();
      drawRef.current();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  // Revoke any cached blob object URLs on unmount
  useEffect(() => {
    const cache = imageCacheRef.current;
    return () => {
      if (inertiaRafRef.current) window.cancelAnimationFrame(inertiaRafRef.current);
      if (fitRafRef.current) window.cancelAnimationFrame(fitRafRef.current);
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      try {
        speechRef.current?.stop();
      } catch {
        // Ignore already-stopped recognition
      }
      for (const entry of cache.values()) {
        if (entry.objectUrl) URL.revokeObjectURL(entry.objectUrl);
      }
      cache.clear();
    };
  }, []);

  const ensureImageLoaded = useCallback(
    (node: ImageNodeData): ImageCacheEntry | null => {
      const key = node.blobHash || node.src || node.id;
      const cache = imageCacheRef.current;
      const existing = cache.get(key);
      if (existing) return existing;

      const entry: ImageCacheEntry = { status: "loading" };
      cache.set(key, entry);

      const loadSrc = (url: string, ownedObjectUrl?: string) => {
        const img = new Image();
        if (url.startsWith("http://") || url.startsWith("https://")) {
          img.crossOrigin = "anonymous";
        }
        img.onload = () => {
          entry.status = "ready";
          entry.img = img;
          if (ownedObjectUrl) entry.objectUrl = ownedObjectUrl;
          drawRef.current();
        };
        img.onerror = () => {
          entry.status = "error";
          if (ownedObjectUrl) URL.revokeObjectURL(ownedObjectUrl);
          drawRef.current();
        };
        img.src = url;
      };

      const safeInline = isSafeImageSrc(node.src);
      if (safeInline) {
        loadSrc(safeInline);
      } else if (node.blobHash && blobStore) {
        void blobStore
          .getObjectUrl(node.blobHash)
          .then((resolved) => {
            if (!resolved) {
              entry.status = "error";
              return;
            }
            loadSrc(resolved, resolved);
          })
          .catch(() => {
            entry.status = "error";
          });
      } else {
        entry.status = "error";
      }

      return entry;
    },
    [blobStore],
  );

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const width = Math.max(0, Math.floor(rect.width));
    const height = Math.max(0, Math.floor(rect.height));
    if (width === 0 || height === 0) return;

    const pal = paletteRef.current;
    const dpr = Math.min(window.devicePixelRatio || 1, pal.isLowPower ? 1.5 : 2);
    const targetW = Math.floor(width * dpr);
    const targetH = Math.floor(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = pal.canvasBg;
    ctx.fillRect(0, 0, width, height);

    const cam = cameraRef.current;

    // Dot grid
    const stepPx = 48 * cam.zoom;
    if (stepPx >= 14) {
      ctx.fillStyle = pal.dot;
      const offsetX = ((cam.x % stepPx) + stepPx) % stepPx;
      const offsetY = ((cam.y % stepPx) + stepPx) % stepPx;
      for (let gx = offsetX; gx < width; gx += stepPx) {
        for (let gy = offsetY; gy < height; gy += stepPx) {
          ctx.fillRect(gx - 1, gy - 1, 2, 2);
        }
      }
    }

    ctx.save();
    ctx.translate(cam.x, cam.y);
    ctx.scale(cam.zoom, cam.zoom);

    const viewMinX = -cam.x / cam.zoom - 60;
    const viewMinY = -cam.y / cam.zoom - 60;
    const viewMaxX = (width - cam.x) / cam.zoom + 60;
    const viewMaxY = (height - cam.y) / cam.zoom + 60;

    const drag = dragNodeRef.current;
    const resolvedNodes = filteredNodes.map((n) =>
      drag && drag.id === n.id ? { ...n, x: drag.currentX, y: drag.currentY } : n,
    );
    const nodesById = new Map<string, CanvasNode>();
    for (const n of resolvedNodes) nodesById.set(n.id, n);

    const frames = resolvedNodes
      .filter((n): n is FrameNodeData => n.type === "frame")
      .sort((a, b) => a.order - b.order || a.zIndex - b.zIndex);
    const cards = resolvedNodes
      .filter((n) => n.type !== "frame")
      .sort((a, b) => a.zIndex - b.zIndex);

    // 1. Frames first (tinted rounded containers + crisp header pills)
    for (const frame of frames) {
      if (
        frame.x + frame.width < viewMinX ||
        frame.x > viewMaxX ||
        frame.y + frame.height < viewMinY ||
        frame.y > viewMaxY
      ) {
        continue;
      }
      const isSelected = frame.id === selectedNodeId;
      const frameColor = frame.color && frame.color !== "#111827" ? frame.color : pal.accent;
      drawRoundedRect(ctx, frame.x, frame.y, frame.width, frame.height, 20);
      ctx.fillStyle = rgbaWithAlpha(
        frameColor,
        pal.isLight ? 0.08 : 0.1,
        pal.isLight ? "rgba(3,105,161,0.06)" : "rgba(56,189,248,0.08)",
      );
      ctx.fill();
      ctx.lineWidth = isSelected ? 3 / cam.zoom : 1.5 / cam.zoom;
      ctx.strokeStyle = isSelected ? pal.accent : rgbaWithAlpha(frameColor, 0.55, pal.borderStrong);
      ctx.setLineDash(isSelected ? [] : [8, 6]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Header pill
      if (cam.zoom >= 0.22) {
        const label = `${String(frame.order + 1).padStart(2, "0")}  ${frame.title || "Frame"}`;
        ctx.font = "700 13px Inter, system-ui, sans-serif";
        const pillW = Math.min(frame.width - 24, Math.max(96, ctx.measureText(label).width + 24));
        drawRoundedRect(ctx, frame.x + 12, frame.y - 16, pillW, 28, 14);
        ctx.fillStyle = isSelected ? pal.accent : frameColor;
        ctx.fill();
        ctx.fillStyle = isSelected
          ? pal.accentContrast
          : isBrightHex(frameColor)
            ? "#0f172a"
            : "#f8fafc";
        ctx.textBaseline = "middle";
        ctx.fillText(truncateText(ctx, label, pillW - 18), frame.x + 22, frame.y - 2);
      }
    }

    // 2. Edges / Arrows
    for (const edge of edges) {
      const from = nodesById.get(edge.fromNodeId);
      const to = nodesById.get(edge.toNodeId);
      if (!from || !to) continue;
      const start = getAnchorPoint(from, edge.fromSide, to);
      const end = getAnchorPoint(to, edge.toSide, from);
      const bindings = edge.bindings ?? [];
      const hasBindingError = bindings.some((b) => Boolean(b.error));
      const hasTwoWay = bindings.some((b) => b.mode === "two-way");
      const edgeColor = hasBindingError ? "#f43f5e" : edge.color || pal.accent;
      const strokeW = Math.max(1.5, edge.strokeWidth ?? 2);

      ctx.save();
      if (hasBindingError) {
        ctx.strokeStyle = "rgba(244, 63, 94, 0.25)";
        ctx.lineWidth = strokeW + 5;
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        if (edge.style === "straight") {
          ctx.lineTo(end.x, end.y);
        } else {
          ctx.lineTo((start.x + end.x) * 0.5, start.y);
          ctx.lineTo((start.x + end.x) * 0.5, end.y);
          ctx.lineTo(end.x, end.y);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = edgeColor;
      ctx.lineWidth = strokeW;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (edge.dashed) ctx.setLineDash([7, 5]);

      let midX = (start.x + end.x) * 0.5;
      let midY = (start.y + end.y) * 0.5;
      let endAngle = Math.atan2(end.y - start.y, end.x - start.x);
      let startAngle = endAngle + Math.PI;

      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      if (edge.style === "curved") {
        const dx = Math.abs(end.x - start.x) * 0.5;
        const c1x = start.x + (end.x >= start.x ? Math.max(40, dx) : -Math.max(40, dx));
        const c2x = end.x - (end.x >= start.x ? Math.max(40, dx) : -Math.max(40, dx));
        ctx.bezierCurveTo(c1x, start.y, c2x, end.y, end.x, end.y);
        midX = (start.x + 3 * c1x + 3 * c2x + end.x) / 8;
        midY = (start.y + 3 * start.y + 3 * end.y + end.y) / 8;
        endAngle = end.x >= c2x ? 0 : Math.PI;
        startAngle = start.x <= c1x ? Math.PI : 0;
      } else if (edge.style === "orthogonal") {
        const mx = (start.x + end.x) * 0.5;
        ctx.lineTo(mx, start.y);
        ctx.lineTo(mx, end.y);
        ctx.lineTo(end.x, end.y);
        midX = mx;
        midY = (start.y + end.y) * 0.5;
        endAngle = end.x >= mx ? 0 : Math.PI;
        startAngle = start.x >= mx ? 0 : Math.PI;
      } else {
        ctx.lineTo(end.x, end.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      const arrowSize = Math.max(8, strokeW * 4.2);
      const head = edge.arrowHead ?? (hasTwoWay ? "both" : "end");
      if (head === "end" || head === "both") {
        drawArrowhead(ctx, end.x, end.y, endAngle, arrowSize, edgeColor);
      }
      if (head === "both") {
        drawArrowhead(ctx, start.x, start.y, startAngle, arrowSize, edgeColor);
      }

      // Readable pill label / reactive binding chip
      const firstBinding = bindings[0];
      const bindingChip = hasBindingError
        ? "⚠ Error"
        : bindings.length > 0
          ? firstBinding?.variableName
            ? `${firstBinding.variableName} ${firstBinding.mode === "two-way" ? "↔" : "→"}`
            : `${bindings.length} link${bindings.length === 1 ? "" : "s"} ${hasTwoWay ? "↔" : "→"}`
          : "";
      const pillText = edge.label ? edge.label : bindingChip;
      if (pillText && cam.zoom >= 0.35) {
        ctx.font = "600 11px Inter, system-ui, sans-serif";
        const tw = ctx.measureText(pillText).width;
        const pw = tw + 14;
        const ph = 20;
        drawRoundedRect(ctx, midX - pw / 2, midY - ph / 2, pw, ph, 10);
        ctx.fillStyle = hasBindingError ? "rgba(244, 63, 94, 0.16)" : pal.surface;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = hasBindingError
          ? "#f43f5e"
          : rgbaWithAlpha(edgeColor, 0.7, pal.borderStrong);
        ctx.stroke();
        ctx.fillStyle = hasBindingError ? "#f43f5e" : pal.text;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(pillText, midX, midY + 0.5);
        ctx.textAlign = "left";
      }
      ctx.restore();
    }

    // 3. Freehand Ink Strokes
    for (const stroke of strokes) {
      if (stroke.points.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = stroke.color || pal.accent;
      ctx.lineWidth = Math.max(1.5, stroke.width || 3);
      ctx.globalAlpha = Math.max(0.1, Math.min(1, stroke.opacity ?? 1));
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(stroke.points[0]!.x, stroke.points[0]!.y);
      for (let i = 1; i < stroke.points.length - 1; i += 1) {
        const curr = stroke.points[i]!;
        const next = stroke.points[i + 1]!;
        ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
      }
      const last = stroke.points[stroke.points.length - 1]!;
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
      ctx.restore();
    }

    // 4. All Non-Frame Node Types
    for (const node of cards) {
      if (
        node.x + node.width < viewMinX ||
        node.x > viewMaxX ||
        node.y + node.height < viewMinY ||
        node.y > viewMaxY
      ) {
        continue;
      }

      const isSelected = node.id === selectedNodeId;
      const x = node.x;
      const y = node.y;
      const w = node.width;
      const h = node.collapsed ? 42 : node.height;
      const r = 14;

      // Subtle elevation shadow (skip in low-power mode)
      if (!pal.isLowPower) {
        ctx.save();
        ctx.fillStyle = pal.isLight ? "rgba(15,23,42,0.08)" : "rgba(0,0,0,0.34)";
        drawRoundedRect(ctx, x, y + 4, w, h, r);
        ctx.fill();
        ctx.restore();
      }

      const isSticky = node.type === "sticky";
      const stickyFill = node.color || "#fde047";
      const fill = isSticky
        ? stickyFill
        : node.type === "code"
          ? "#0d1117"
          : pal.surface;
      const inkPrimary = isSticky
        ? isBrightHex(stickyFill)
          ? "#0f172a"
          : "#f8fafc"
        : node.type === "code"
          ? "#e2e8f0"
          : pal.text;
      const inkMuted = isSticky
        ? isBrightHex(stickyFill)
          ? "rgba(15,23,42,0.72)"
          : "rgba(248,250,252,0.75)"
        : node.type === "code"
          ? "#94a3b8"
          : pal.textMuted;

      drawRoundedRect(ctx, x, y, w, h, r);
      ctx.fillStyle = fill;
      ctx.fill();

      ctx.lineWidth = isSelected ? 3 / cam.zoom : 1.25 / cam.zoom;
      ctx.strokeStyle = isSelected
        ? pal.accent
        : isSticky
          ? rgbaWithAlpha(stickyFill, 0.9, pal.border)
          : pal.borderStrong;
      ctx.stroke();

      // Crisp selection halo ring
      if (isSelected) {
        ctx.save();
        drawRoundedRect(ctx, x - 5 / cam.zoom, y - 5 / cam.zoom, w + 10 / cam.zoom, h + 10 / cam.zoom, r + 4 / cam.zoom);
        ctx.strokeStyle = rgbaWithAlpha(pal.accent, 0.38, pal.accent);
        ctx.lineWidth = 4 / cam.zoom;
        ctx.stroke();
        ctx.restore();
      }

      if (cam.zoom < 0.25) {
        // Ultra-zoomed-out block silhouette
        ctx.fillStyle = isSticky ? inkPrimary : node.color && node.color !== "#111827" ? node.color : pal.accent;
        ctx.globalAlpha = 0.35;
        ctx.fillRect(x + 12, y + 12, Math.max(12, w - 24), 10);
        ctx.globalAlpha = 1;
        continue;
      }

      ctx.save();
      drawRoundedRect(ctx, x + 1, y + 1, w - 2, h - 2, r - 1);
      ctx.clip();

      const innerX = x + 14;
      const innerW = Math.max(24, w - 28);
      ctx.textBaseline = "top";

      if (node.type === "sticky") {
        // Top tape accent
        ctx.fillStyle = isBrightHex(stickyFill) ? "rgba(15,23,42,0.12)" : "rgba(255,255,255,0.16)";
        drawRoundedRect(ctx, x + w * 0.5 - 24, y + 8, 48, 5, 2.5);
        ctx.fill();

        if (node.title) {
          ctx.fillStyle = inkPrimary;
          ctx.font = "700 14px Inter, system-ui, sans-serif";
          ctx.fillText(truncateText(ctx, node.title, innerW), innerX, y + 20);
        }
        if (cam.zoom >= 0.35 && !node.collapsed) {
          ctx.fillStyle = inkMuted;
          const fontPx = node.fontSize === "lg" ? 15 : node.fontSize === "sm" ? 11.5 : 13;
          ctx.font = `500 ${fontPx}px Inter, system-ui, sans-serif`;
          const lines = wrapTextLines(ctx, node.text || "Tap to write…", innerW, 6);
          const startY = node.title ? y + 42 : y + 24;
          lines.forEach((ln, idx) => {
            ctx.fillText(ln, innerX, startY + idx * (fontPx + 4));
          });
        }
        if (node.tags.length > 0 && h > 120 && cam.zoom >= 0.5) {
          ctx.font = "600 10px Inter, system-ui, sans-serif";
          let tagX = innerX;
          for (const tag of node.tags.slice(0, 3)) {
            const label = `#${tag}`;
            const tw = ctx.measureText(label).width + 10;
            if (tagX + tw > x + w - 12) break;
            drawRoundedRect(ctx, tagX, y + h - 26, tw, 18, 9);
            ctx.fillStyle = isBrightHex(stickyFill) ? "rgba(15,23,42,0.12)" : "rgba(255,255,255,0.18)";
            ctx.fill();
            ctx.fillStyle = inkPrimary;
            ctx.fillText(label, tagX + 5, y + h - 21);
            tagX += tw + 5;
          }
        }
      } else if (node.type === "checklist") {
        const doneCount = node.items.filter((i) => i.done).length;
        const total = node.items.length;
        ctx.fillStyle = pal.success;
        ctx.fillRect(x, y, w, 4);

        ctx.fillStyle = inkPrimary;
        ctx.font = "700 14px Inter, system-ui, sans-serif";
        ctx.fillText(truncateText(ctx, node.title || "Checklist", innerW - 48), innerX, y + 14);

        // Live done/total pill
        const ratioLabel = `${doneCount}/${total}`;
        ctx.font = "700 10.5px Inter, system-ui, sans-serif";
        const pillW = Math.max(36, ctx.measureText(ratioLabel).width + 12);
        drawRoundedRect(ctx, x + w - 14 - pillW, y + 13, pillW, 19, 9.5);
        ctx.fillStyle = rgbaWithAlpha(pal.success, 0.16, pal.surfaceElevated);
        ctx.fill();
        ctx.fillStyle = pal.success;
        ctx.textAlign = "center";
        ctx.fillText(ratioLabel, x + w - 14 - pillW / 2, y + 17);
        ctx.textAlign = "left";

        if (!node.collapsed && cam.zoom >= 0.35) {
          // Progress bar
          drawRoundedRect(ctx, innerX, y + 38, innerW, 6, 3);
          ctx.fillStyle = pal.surfaceElevated;
          ctx.fill();
          if (total > 0 && doneCount > 0) {
            drawRoundedRect(ctx, innerX, y + 38, Math.max(6, (innerW * doneCount) / total), 6, 3);
            ctx.fillStyle = pal.success;
            ctx.fill();
          }

          // Rows
          let rowY = y + 54;
          for (const item of node.items.slice(0, 6)) {
            if (rowY > y + h - 22) break;
            ctx.font = "500 12.5px Inter, system-ui, sans-serif";
            ctx.fillStyle = item.done ? pal.success : inkMuted;
            ctx.fillText(item.done ? "☑" : "☐", innerX, rowY);
            ctx.fillStyle = item.done ? inkMuted : inkPrimary;
            ctx.fillText(truncateText(ctx, item.text, innerW - 22), innerX + 20, rowY + 0.5);
            rowY += 24;
          }
          if (node.items.length > 6 && rowY < y + h - 10) {
            ctx.fillStyle = inkMuted;
            ctx.font = "600 10.5px Inter, system-ui, sans-serif";
            ctx.fillText(`+${node.items.length - 6} more`, innerX, rowY);
          }
        }
      } else if (node.type === "kanban") {
        ctx.fillStyle = pal.accent;
        ctx.fillRect(x, y, w, 4);
        ctx.fillStyle = inkPrimary;
        ctx.font = "700 14px Inter, system-ui, sans-serif";
        ctx.fillText(truncateText(ctx, node.title || "Kanban", innerW), innerX, y + 14);

        if (!node.collapsed && cam.zoom >= 0.35) {
          const cols = node.columns;
          const colGap = 8;
          const colCount = Math.max(1, cols.length);
          const colW = (innerW - colGap * (colCount - 1)) / colCount;
          const colTop = y + 40;
          const colH = Math.max(60, h - 54);
          cols.forEach((col, cIdx) => {
            const cx = innerX + cIdx * (colW + colGap);
            drawRoundedRect(ctx, cx, colTop, colW, colH, 10);
            ctx.fillStyle = pal.surfaceElevated;
            ctx.fill();
            ctx.font = "700 10.5px Inter, system-ui, sans-serif";
            ctx.fillStyle = inkMuted;
            ctx.fillText(truncateText(ctx, col.title, colW - 28), cx + 8, colTop + 8);
            ctx.fillStyle = pal.accent;
            ctx.textAlign = "right";
            ctx.fillText(String(col.cards.length), cx + colW - 8, colTop + 8);
            ctx.textAlign = "left";

            let cy = colTop + 28;
            for (const card of col.cards.slice(0, 4)) {
              if (cy + 26 > colTop + colH - 6) break;
              drawRoundedRect(ctx, cx + 6, cy, colW - 12, 24, 6);
              ctx.fillStyle = pal.surface;
              ctx.fill();
              ctx.font = "500 10.5px Inter, system-ui, sans-serif";
              ctx.fillStyle = card.done ? inkMuted : inkPrimary;
              ctx.fillText(truncateText(ctx, card.title, colW - 22), cx + 12, cy + 6);
              cy += 29;
            }
          });
        }
      } else if (node.type === "image") {
        const cacheEntry = ensureImageLoaded(node);
        const pad = 8;
        const capH = node.caption || node.fileName ? 28 : 8;
        const imgW = Math.max(10, w - pad * 2);
        const imgH = Math.max(10, h - pad - capH);

        ctx.save();
        drawRoundedRect(ctx, x + pad, y + pad, imgW, imgH, 9);
        ctx.fillStyle = pal.surfaceElevated;
        ctx.fill();
        ctx.clip();

        if (cacheEntry?.status === "ready" && cacheEntry.img) {
          const im = cacheEntry.img;
          const scale = Math.max(imgW / Math.max(1, im.naturalWidth), imgH / Math.max(1, im.naturalHeight));
          const dw = im.naturalWidth * scale;
          const dh = im.naturalHeight * scale;
          ctx.drawImage(im, x + pad + (imgW - dw) * 0.5, y + pad + (imgH - dh) * 0.5, dw, dh);
        } else {
          // Crisp vector placeholder (never literal "image" text)
          const cx = x + pad + imgW * 0.5;
          const cy = y + pad + imgH * 0.5;
          ctx.strokeStyle = pal.textMuted;
          ctx.lineWidth = 2;
          drawRoundedRect(ctx, cx - 22, cy - 16, 44, 32, 5);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cx - 10, cy - 6, 4, 0, Math.PI * 2);
          ctx.fillStyle = pal.textMuted;
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(cx - 18, cy + 12);
          ctx.lineTo(cx - 4, cy - 2);
          ctx.lineTo(cx + 6, cy + 8);
          ctx.lineTo(cx + 12, cy + 2);
          ctx.lineTo(cx + 18, cy + 12);
          ctx.stroke();
        }
        ctx.restore();

        const markerCount = node.markers?.length ?? 0;
        if (markerCount > 0) {
          drawRoundedRect(ctx, x + w - 42, y + 14, 28, 20, 10);
          ctx.fillStyle = pal.accent;
          ctx.fill();
          ctx.fillStyle = pal.accentContrast;
          ctx.font = "700 10.5px Inter, system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(String(markerCount), x + w - 28, y + 19);
          ctx.textAlign = "left";
        }
        if (node.caption || node.fileName) {
          ctx.fillStyle = inkMuted;
          ctx.font = "500 11px Inter, system-ui, sans-serif";
          ctx.fillText(
            truncateText(ctx, node.caption || node.fileName || "", innerW),
            innerX,
            y + h - 20,
          );
        }
      } else if (node.type === "markdown") {
        ctx.fillStyle = pal.accent;
        ctx.fillRect(x, y, w, 4);
        ctx.fillStyle = inkPrimary;
        ctx.font = "700 14px Inter, system-ui, sans-serif";
        ctx.fillText(truncateText(ctx, node.title || "Note", innerW), innerX, y + 14);
        if (!node.collapsed && cam.zoom >= 0.35) {
          const mdLines = node.markdown
            .split(/\r?\n/)
            .map((l) => l.replace(/^#{1,3}\s+/, "").replace(/^>\s+/, "▏ ").replace(/^[-*]\s+\[x\]\s+/i, "☑ ").replace(/^[-*]\s+\[ \]\s+/, "☐ ").replace(/\*\*/g, ""))
            .filter((l) => l.trim().length > 0);
          let ly = y + 40;
          for (const line of mdLines.slice(0, 7)) {
            if (ly > y + h - 18) break;
            ctx.fillStyle = line.startsWith("☑") ? pal.success : inkMuted;
            ctx.font = "400 12px Inter, system-ui, sans-serif";
            ctx.fillText(truncateText(ctx, line, innerW), innerX, ly);
            ly += 19;
          }
        }
      } else if (node.type === "code") {
        // Header with language badge
        ctx.fillStyle = "rgba(255,255,255,0.06)";
        ctx.fillRect(x, y, w, 34);
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "600 12.5px Inter, system-ui, sans-serif";
        ctx.fillText(truncateText(ctx, node.title || "Code", innerW - 68), innerX, y + 10);

        const langBadge = node.language.toUpperCase().slice(0, 6);
        ctx.font = "700 10px ui-monospace, SFMono-Regular, monospace";
        const bw = Math.max(36, ctx.measureText(langBadge).width + 12);
        drawRoundedRect(ctx, x + w - 12 - bw, y + 8, bw, 18, 6);
        ctx.fillStyle = rgbaWithAlpha(pal.accent, 0.25, "#1e293b");
        ctx.fill();
        ctx.fillStyle = "#38bdf8";
        ctx.textAlign = "center";
        ctx.fillText(langBadge, x + w - 12 - bw / 2, y + 12);
        ctx.textAlign = "left";

        if (!node.collapsed && cam.zoom >= 0.35) {
          ctx.font = "400 11.5px ui-monospace, SFMono-Regular, monospace";
          const codeLines = node.code.split(/\r?\n/).slice(0, 7);
          let cy = y + 46;
          for (const ln of codeLines) {
            if (cy > y + h - 30) break;
            ctx.fillStyle = "#cbd5e1";
            ctx.fillText(truncateText(ctx, ln, innerW), innerX, cy);
            cy += 17;
          }
          if (node.lastOutput) {
            ctx.fillStyle = "rgba(52,211,153,0.12)";
            ctx.fillRect(x, y + h - 28, w, 28);
            ctx.fillStyle = "#34d399";
            ctx.font = "500 10.5px ui-monospace, SFMono-Regular, monospace";
            ctx.fillText(truncateText(ctx, `> ${node.lastOutput}`, innerW), innerX, y + h - 19);
          }
        }
      } else if (node.type === "miniapp") {
        ctx.fillStyle = "#a78bfa";
        ctx.fillRect(x, y, w, 4);
        ctx.fillStyle = inkPrimary;
        ctx.font = "700 13.5px Inter, system-ui, sans-serif";
        ctx.fillText(truncateText(ctx, node.title || node.appKind, innerW - 58), innerX, y + 14);

        const kindLabel = node.appKind.toUpperCase().slice(0, 7);
        ctx.font = "700 9.5px Inter, system-ui, sans-serif";
        const kw = ctx.measureText(kindLabel).width + 12;
        drawRoundedRect(ctx, x + w - 12 - kw, y + 12, kw, 18, 9);
        ctx.fillStyle = pal.surfaceElevated;
        ctx.fill();
        ctx.fillStyle = "#a78bfa";
        ctx.textAlign = "center";
        ctx.fillText(kindLabel, x + w - 12 - kw / 2, y + 16);
        ctx.textAlign = "left";

        if (!node.collapsed && cam.zoom >= 0.3) {
          const st = node.state ?? {};
          if (node.appKind === "slider") {
            const params = Array.isArray(st.params) ? (st.params as SliderParam[]) : [];
            const shown = params.slice(0, 4);
            if (shown.length === 0) {
              ctx.fillStyle = inkMuted;
              ctx.font = "500 12px Inter, system-ui, sans-serif";
              ctx.fillText("Tap Edit to add parameters", innerX, y + 54);
            } else {
              shown.forEach((p, idx) => {
                const py = y + 48 + idx * 32;
                if (py + 24 > y + h - 8) return;
                ctx.fillStyle = inkPrimary;
                ctx.font = "600 11.5px Inter, system-ui, sans-serif";
                ctx.fillText(truncateText(ctx, p.label || p.name, innerW - 76), innerX, py);
                ctx.textAlign = "right";
                ctx.fillStyle = "#a78bfa";
                ctx.font = "700 11.5px ui-monospace, SFMono-Regular, monospace";
                ctx.fillText(`${p.value}${p.unit ? ` ${p.unit}` : ""}`, innerX + innerW, py);
                ctx.textAlign = "left";
                const trackY = py + 16;
                const pct =
                  p.max > p.min ? Math.max(0, Math.min(1, (p.value - p.min) / (p.max - p.min))) : 0;
                drawRoundedRect(ctx, innerX, trackY, innerW, 6, 3);
                ctx.fillStyle = pal.surfaceElevated;
                ctx.fill();
                drawRoundedRect(ctx, innerX, trackY, Math.max(6, innerW * pct), 6, 3);
                ctx.fillStyle = "#a78bfa";
                ctx.fill();
              });
            }
          } else {
            const bigVal =
              node.appKind === "calculator"
                ? String(st.result ?? "0")
                : node.appKind === "counter"
                  ? String(Number(st.count ?? 0))
                  : node.appKind === "timer"
                    ? formatDuration(Number(st.durationSec ?? 1500))
                    : String(st.value ?? "—");

            drawRoundedRect(ctx, innerX, y + 48, innerW, Math.max(58, h * 0.28), 12);
            ctx.fillStyle = pal.surfaceElevated;
            ctx.fill();
            ctx.fillStyle = inkPrimary;
            ctx.font = "800 32px ui-monospace, SFMono-Regular, monospace";
            ctx.textAlign = "right";
            ctx.textBaseline = "middle";
            ctx.fillText(
              truncateText(ctx, bigVal, innerW - 22),
              innerX + innerW - 12,
              y + 48 + Math.max(58, h * 0.28) * 0.52,
            );
            ctx.textAlign = "left";
            ctx.textBaseline = "top";

            const subLine =
              node.appKind === "calculator"
                ? String(st.expr || "Tap Edit to calculate")
                : node.appKind === "counter"
                  ? `Goal target: ${Number(st.target ?? 10)}`
                  : node.appKind === "timer"
                    ? `Sessions completed: ${Number(st.sessions ?? 0)}`
                    : node.appKind;
            ctx.fillStyle = inkMuted;
            ctx.font = "500 12px Inter, system-ui, sans-serif";
            ctx.fillText(
              truncateText(ctx, subLine, innerW),
              innerX,
              y + 58 + Math.max(58, h * 0.28),
            );
          }
        }
      } else if (node.type === "pdf") {
        ctx.fillStyle = pal.danger;
        ctx.fillRect(x, y, w, 4);
        drawRoundedRect(ctx, innerX, y + 16, 40, 22, 6);
        ctx.fillStyle = rgbaWithAlpha(pal.danger, 0.16, pal.surfaceElevated);
        ctx.fill();
        ctx.fillStyle = pal.danger;
        ctx.font = "800 10.5px Inter, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("PDF", innerX + 20, y + 22);
        ctx.textAlign = "left";

        ctx.fillStyle = inkMuted;
        ctx.font = "600 11px Inter, system-ui, sans-serif";
        ctx.textAlign = "right";
        ctx.fillText(`p. ${node.currentPage}/${node.pageCount}`, x + w - 14, y + 21);
        ctx.textAlign = "left";

        ctx.fillStyle = inkPrimary;
        ctx.font = "700 13.5px Inter, system-ui, sans-serif";
        ctx.fillText(truncateText(ctx, node.fileName || node.title || "Document.pdf", innerW), innerX, y + 48);

        if (!node.collapsed && node.extractedText && cam.zoom >= 0.4) {
          ctx.fillStyle = inkMuted;
          ctx.font = "400 11.5px Inter, system-ui, sans-serif";
          wrapTextLines(ctx, node.extractedText, innerW, 5).forEach((ln, idx) => {
            ctx.fillText(ln, innerX, y + 74 + idx * 17);
          });
        }
      } else if (node.type === "video") {
        const vpH = Math.max(80, h - 54);
        drawRoundedRect(ctx, x + 8, y + 8, w - 16, vpH, 10);
        ctx.fillStyle = "#090d16";
        ctx.fill();

        const cx = x + w * 0.5;
        const cy = y + 8 + vpH * 0.5;
        ctx.beginPath();
        ctx.arc(cx, cy, 24, 0, Math.PI * 2);
        ctx.fillStyle = rgbaWithAlpha(pal.accent, 0.9, "#38bdf8");
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(cx - 6, cy - 10);
        ctx.lineTo(cx + 11, cy);
        ctx.lineTo(cx - 6, cy + 10);
        ctx.closePath();
        ctx.fillStyle = pal.accentContrast;
        ctx.fill();

        ctx.fillStyle = inkPrimary;
        ctx.font = "600 12.5px Inter, system-ui, sans-serif";
        ctx.fillText(truncateText(ctx, node.fileName || node.title || "Video", innerW), innerX, y + h - 38);
        ctx.fillStyle = inkMuted;
        ctx.font = "500 11px Inter, system-ui, sans-serif";
        ctx.fillText(`${node.bookmarks.length} bookmark${node.bookmarks.length === 1 ? "" : "s"}`, innerX, y + h - 20);
      } else if (node.type === "gantt") {
        ctx.fillStyle = "#38bdf8";
        ctx.fillRect(x, y, w, 4);
        ctx.fillStyle = inkPrimary;
        ctx.font = "700 13.5px Inter, system-ui, sans-serif";
        ctx.fillText(truncateText(ctx, node.title || "Gantt Timeline", innerW - 56), innerX, y + 14);

        const avg =
          node.tasks.length > 0
            ? Math.round(node.tasks.reduce((sum, t) => sum + t.progress, 0) / node.tasks.length)
            : 0;
        drawRoundedRect(ctx, x + w - 58, y + 12, 46, 18, 9);
        ctx.fillStyle = "rgba(56,189,248,0.18)";
        ctx.fill();
        ctx.fillStyle = "#38bdf8";
        ctx.font = "700 10px ui-monospace, SFMono-Regular, monospace";
        ctx.textAlign = "center";
        ctx.fillText(`${avg}%`, x + w - 35, y + 16);
        ctx.textAlign = "left";

        if (!node.collapsed && cam.zoom >= 0.3) {
          const shown = node.tasks.slice(0, 5);
          shown.forEach((t, idx) => {
            const ty = y + 46 + idx * 28;
            if (ty + 20 > y + h - 22) return;
            ctx.fillStyle = inkMuted;
            ctx.font = "500 10.5px Inter, system-ui, sans-serif";
            ctx.fillText(truncateText(ctx, t.title, Math.min(92, innerW * 0.36)), innerX, ty + 2);
            const bx = innerX + Math.min(98, innerW * 0.38);
            const bw = Math.max(24, innerX + innerW - bx);
            drawRoundedRect(ctx, bx, ty + 2, bw, 12, 6);
            ctx.fillStyle = pal.surfaceElevated;
            ctx.fill();
            const spanStart = (idx * 0.14) % 0.4;
            const spanW = bw * Math.max(0.24, Math.min(0.75, 0.35 + (t.progress / 100) * 0.3));
            drawRoundedRect(ctx, bx + bw * spanStart, ty + 2, Math.min(bw * (1 - spanStart), spanW), 12, 6);
            ctx.fillStyle = t.color || "#38bdf8";
            ctx.fill();
          });
          ctx.fillStyle = inkMuted;
          ctx.font = "500 10.5px Inter, system-ui, sans-serif";
          ctx.fillText(`${node.tasks.length} task${node.tasks.length === 1 ? "" : "s"} · ${node.zoomScale}`, innerX, y + h - 18);
        }
      } else if (node.type === "table") {
        ctx.fillStyle = "#10b981";
        ctx.fillRect(x, y, w, 4);
        ctx.fillStyle = inkPrimary;
        ctx.font = "700 13.5px Inter, system-ui, sans-serif";
        ctx.fillText(truncateText(ctx, node.title || "Live Table", innerW - 60), innerX, y + 14);

        drawRoundedRect(ctx, x + w - 62, y + 12, 50, 18, 9);
        ctx.fillStyle = "rgba(16,185,129,0.18)";
        ctx.fill();
        ctx.fillStyle = "#10b981";
        ctx.font = "700 10px ui-monospace, SFMono-Regular, monospace";
        ctx.textAlign = "center";
        ctx.fillText(`${node.rows.length} rows`, x + w - 37, y + 16);
        ctx.textAlign = "left";

        if (!node.collapsed && cam.zoom >= 0.3) {
          const cols = node.columns.slice(0, 3);
          const colW = cols.length > 0 ? (innerW - (cols.length - 1) * 4) / cols.length : innerW;
          const headerY = y + 44;
          cols.forEach((col, cIdx) => {
            const cx = innerX + cIdx * (colW + 4);
            drawRoundedRect(ctx, cx, headerY, colW, 20, 5);
            ctx.fillStyle = pal.surfaceElevated;
            ctx.fill();
            ctx.fillStyle = "#10b981";
            ctx.font = "700 10px Inter, system-ui, sans-serif";
            ctx.fillText(truncateText(ctx, col.name, colW - 8), cx + 5, headerY + 5);
          });
          node.rows.slice(0, 4).forEach((row, rIdx) => {
            const ry = headerY + 25 + rIdx * 22;
            if (ry + 18 > y + h - 8) return;
            cols.forEach((col, cIdx) => {
              const cx = innerX + cIdx * (colW + 4);
              drawRoundedRect(ctx, cx, ry, colW, 18, 4);
              ctx.fillStyle = rgbaWithAlpha(pal.surfaceElevated, 0.55, pal.surface);
              ctx.fill();
              ctx.fillStyle = inkPrimary;
              ctx.font = "500 10px Inter, system-ui, sans-serif";
              ctx.fillText(truncateText(ctx, String(row.cells[col.id] ?? ""), colW - 8), cx + 5, ry + 4);
            });
          });
        }
      } else if (node.type === "chart") {
        ctx.fillStyle = "#8b5cf6";
        ctx.fillRect(x, y, w, 4);
        ctx.fillStyle = inkPrimary;
        ctx.font = "700 13.5px Inter, system-ui, sans-serif";
        ctx.fillText(truncateText(ctx, node.title || "Live Chart", innerW - 60), innerX, y + 14);

        const kindText = node.chartKind.toUpperCase();
        drawRoundedRect(ctx, x + w - 58, y + 12, 46, 18, 9);
        ctx.fillStyle = "rgba(139,92,246,0.18)";
        ctx.fill();
        ctx.fillStyle = "#a78bfa";
        ctx.font = "700 9.5px Inter, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(kindText, x + w - 35, y + 16);
        ctx.textAlign = "left";

        if (!node.collapsed && cam.zoom >= 0.3) {
          const pts = node.series;
          const areaY = y + 44;
          const areaH = Math.max(48, h - 78);
          if (node.chartKind === "kpi") {
            const val = pts[pts.length - 1]?.value ?? 0;
            ctx.fillStyle = inkPrimary;
            ctx.font = "800 34px ui-monospace, SFMono-Regular, monospace";
            ctx.fillText(`${val}${node.unit ?? ""}`, innerX, areaY + 18, innerW);
            ctx.fillStyle = inkMuted;
            ctx.font = "500 11.5px Inter, system-ui, sans-serif";
            ctx.fillText(truncateText(ctx, node.subtitle || (node.targetValue !== undefined ? `Target: ${node.targetValue}${node.unit ?? ""}` : "KPI metric"), innerW), innerX, areaY + 62);
          } else if (node.chartKind === "donut") {
            const total = pts.reduce((sum, p) => sum + Math.max(0, p.value), 0) || 1;
            const cx = innerX + Math.min(innerW * 0.35, 48);
            const cy = areaY + areaH * 0.5;
            const rad = Math.min(36, areaH * 0.42);
            let startAng = -Math.PI * 0.5;
            pts.slice(0, 5).forEach((pt, idx) => {
              const slice = (Math.max(0, pt.value) / total) * Math.PI * 2;
              ctx.beginPath();
              ctx.strokeStyle = pt.color || ["#8b5cf6", "#38bdf8", "#10b981", "#f59e0b", "#ec4899"][idx % 5]!;
              ctx.lineWidth = 10;
              ctx.arc(cx, cy, rad, startAng, startAng + slice);
              ctx.stroke();
              startAng += slice;
            });
            const legendX = cx + rad + 18;
            pts.slice(0, 4).forEach((pt, idx) => {
              ctx.fillStyle = inkPrimary;
              ctx.font = "500 10.5px Inter, system-ui, sans-serif";
              ctx.fillText(truncateText(ctx, `${pt.label}: ${pt.value}${node.unit ?? ""}`, Math.max(20, innerX + innerW - legendX)), legendX, areaY + 10 + idx * 18);
            });
          } else {
            const maxVal = Math.max(1, ...pts.map((p) => Math.abs(p.value)));
            const count = Math.max(1, Math.min(6, pts.length));
            const gap = 8;
            const bw = (innerW - gap * (count - 1)) / count;
            pts.slice(0, count).forEach((pt, idx) => {
              const bh = Math.max(6, (Math.abs(pt.value) / maxVal) * (areaH - 18));
              const bx = innerX + idx * (bw + gap);
              const by = areaY + areaH - 16 - bh;
              drawRoundedRect(ctx, bx, by, bw, bh, 5);
              ctx.fillStyle = pt.color || "#8b5cf6";
              ctx.fill();
              ctx.fillStyle = inkMuted;
              ctx.font = "500 9.5px Inter, system-ui, sans-serif";
              ctx.textAlign = "center";
              ctx.fillText(truncateText(ctx, pt.label, bw + 4), bx + bw / 2, areaY + areaH - 10);
              ctx.textAlign = "left";
            });
          }
          ctx.fillStyle = inkMuted;
          ctx.font = "500 10.5px Inter, system-ui, sans-serif";
          ctx.fillText(`${pts.length} point${pts.length === 1 ? "" : "s"}${node.unit ? ` · ${node.unit}` : ""}`, innerX, y + h - 18);
        }
      } else if (node.type === "mindmap") {
        ctx.fillStyle = "#ec4899";
        ctx.fillRect(x, y, w, 4);
        ctx.fillStyle = inkPrimary;
        ctx.font = "700 13.5px Inter, system-ui, sans-serif";
        ctx.fillText(truncateText(ctx, node.title || "Mind-Map", innerW - 58), innerX, y + 14);

        if (!node.collapsed && cam.zoom >= 0.3) {
          const rootBranch = node.branches.find((b) => b.parentId === null) ?? node.branches[0];
          const children = node.branches.filter((b) => b.id !== rootBranch?.id).slice(0, 4);
          const rootW = Math.min(104, innerW * 0.4);
          const rootY = y + Math.max(46, h * 0.42);
          drawRoundedRect(ctx, innerX, rootY, rootW, 26, 13);
          ctx.fillStyle = "#ec4899";
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.font = "700 11px Inter, system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(truncateText(ctx, rootBranch?.text || node.title || "Root", rootW - 12), innerX + rootW / 2, rootY + 8);
          ctx.textAlign = "left";

          const bx = innerX + rootW + 22;
          const bw = Math.max(36, innerX + innerW - bx);
          children.forEach((b, idx) => {
            const by = y + 48 + idx * 28;
            if (by + 20 > y + h - 22) return;
            ctx.beginPath();
            ctx.strokeStyle = rgbaWithAlpha(b.color || "#ec4899", 0.55, "#ec4899");
            ctx.lineWidth = 1.5;
            ctx.moveTo(innerX + rootW, rootY + 13);
            ctx.lineTo(bx, by + 10);
            ctx.stroke();
            drawRoundedRect(ctx, bx, by, bw, 20, 10);
            ctx.fillStyle = pal.surfaceElevated;
            ctx.fill();
            ctx.strokeStyle = rgbaWithAlpha(b.color || "#ec4899", 0.65, pal.borderStrong);
            ctx.stroke();
            ctx.fillStyle = inkPrimary;
            ctx.font = "500 10.5px Inter, system-ui, sans-serif";
            ctx.fillText(truncateText(ctx, b.text, bw - 12), bx + 8, by + 5);
          });
          ctx.fillStyle = inkMuted;
          ctx.font = "500 10.5px Inter, system-ui, sans-serif";
          ctx.fillText(`${node.branches.length} branch${node.branches.length === 1 ? "" : "es"} · ${node.layout}`, innerX, y + h - 18);
        }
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
        ctx.fillRect(x, y, w, 4);
        ctx.fillStyle = inkPrimary;
        ctx.font = "700 13.5px Inter, system-ui, sans-serif";
        ctx.fillText(truncateText(ctx, node.title || "Decision Gate", innerW - 76), innerX, y + 14);

        drawRoundedRect(ctx, x + w - 76, y + 12, 64, 18, 9);
        ctx.fillStyle = rgbaWithAlpha(statusColor, 0.2, pal.surfaceElevated);
        ctx.fill();
        ctx.fillStyle = statusColor;
        ctx.font = "700 9.5px Inter, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(node.status.toUpperCase(), x + w - 44, y + 16);
        ctx.textAlign = "left";

        if (!node.collapsed && cam.zoom >= 0.3) {
          if (node.summary) {
            ctx.fillStyle = inkMuted;
            ctx.font = "400 11.5px Inter, system-ui, sans-serif";
            wrapTextLines(ctx, node.summary, innerW, 2).forEach((ln, idx) => {
              ctx.fillText(ln, innerX, y + 46 + idx * 16);
            });
          }
          const optStartY = node.summary ? y + 84 : y + 48;
          node.options.slice(0, 3).forEach((opt, idx) => {
            const oy = optStartY + idx * 24;
            if (oy + 18 > y + h - 22) return;
            const chosen = opt.id === node.chosenOptionId;
            drawRoundedRect(ctx, innerX, oy, innerW, 20, 6);
            ctx.fillStyle = chosen ? rgbaWithAlpha(statusColor, 0.2, pal.surfaceElevated) : pal.surfaceElevated;
            ctx.fill();
            ctx.fillStyle = chosen ? statusColor : inkPrimary;
            ctx.font = chosen ? "700 10.5px Inter, system-ui, sans-serif" : "500 10.5px Inter, system-ui, sans-serif";
            ctx.fillText(truncateText(ctx, `${chosen ? "✓ " : "○ "}${opt.title}`, innerW - 36), innerX + 8, oy + 5);
            if (opt.score !== undefined) {
              ctx.textAlign = "right";
              ctx.fillStyle = inkMuted;
              ctx.fillText(`${opt.score}/10`, innerX + innerW - 6, oy + 5);
              ctx.textAlign = "left";
            }
          });
          ctx.fillStyle = inkMuted;
          ctx.font = "500 10.5px Inter, system-ui, sans-serif";
          ctx.fillText(`${node.options.length} option${node.options.length === 1 ? "" : "s"}${node.stamp ? " · Signed" : ""}`, innerX, y + h - 18);
        }
      }

      ctx.restore();
    }

    ctx.restore();
  }, [edges, ensureImageLoaded, filteredNodes, selectedNodeId, strokes]);

  drawRef.current = renderCanvas;

  const animateCameraTo = useCallback((target: Camera) => {
    if (fitRafRef.current) {
      window.cancelAnimationFrame(fitRafRef.current);
      fitRafRef.current = 0;
    }
    const reduced =
      paletteRef.current.isLowPower ||
      (typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    if (reduced) {
      cameraRef.current = target;
      drawRef.current();
      return;
    }
    const start = { ...cameraRef.current };
    const startTime = performance.now();
    const duration = 260;
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const ease = 1 - Math.pow(1 - t, 3);
      cameraRef.current = {
        x: start.x + (target.x - start.x) * ease,
        y: start.y + (target.y - start.y) * ease,
        zoom: start.zoom + (target.zoom - start.zoom) * ease,
      };
      drawRef.current();
      if (t < 1) {
        fitRafRef.current = window.requestAnimationFrame(step);
      } else {
        fitRafRef.current = 0;
      }
    };
    fitRafRef.current = window.requestAnimationFrame(step);
  }, []);

  const fitToNodes = useCallback(
    (targetNodes: CanvasNode[], animate = true) => {
      const container = containerRef.current;
      if (!container || targetNodes.length === 0) return false;
      const rect = container.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return false;

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const n of targetNodes) {
        minX = Math.min(minX, n.x);
        minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x + n.width);
        maxY = Math.max(maxY, n.y + n.height);
      }
      const padX = 32;
      const padTop = 44;
      const padBottom = 88;
      const availW = Math.max(60, rect.width - padX * 2);
      const availH = Math.max(60, rect.height - padTop - padBottom);
      const bw = Math.max(80, maxX - minX);
      const bh = Math.max(80, maxY - minY);
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min(availW / bw, availH / bh)));
      const next: Camera = {
        x: rect.width / 2 - ((minX + maxX) / 2) * zoom,
        y: padTop + availH / 2 - ((minY + maxY) / 2) * zoom,
        zoom,
      };
      if (animate) animateCameraTo(next);
      else {
        cameraRef.current = next;
        drawRef.current();
      }
      return true;
    },
    [animateCameraTo],
  );

  const fitView = useCallback(() => {
    const targets = filteredNodes.length > 0 ? filteredNodes : nodes;
    if (targets.length === 0) {
      animateCameraTo({ x: 40, y: 40, zoom: 0.85 });
      return;
    }
    fitToNodes(targets, true);
  }, [animateCameraTo, filteredNodes, fitToNodes, nodes]);

  // Reset auto-fit marker whenever roomId changes
  useEffect(() => {
    autoFittedKeyRef.current = null;
    lastNodeCountRef.current = 0;
  }, [roomId]);

  // Auto-fit on first non-empty data (0 -> N > 0) or room change
  useEffect(() => {
    if (viewMode !== "canvas") return;
    const key = roomId ?? "__default__";
    const transitionedFromEmpty = lastNodeCountRef.current === 0 && nodes.length > 0;
    lastNodeCountRef.current = nodes.length;
    if (nodes.length > 0 && (transitionedFromEmpty || autoFittedKeyRef.current !== key)) {
      if (fitToNodes(nodes, false)) {
        autoFittedKeyRef.current = key;
      }
    }
  }, [fitToNodes, nodes, roomId, viewMode]);

  // ResizeObserver + orientation/visualViewport listener
  useEffect(() => {
    if (viewMode !== "canvas") return;
    const container = containerRef.current;
    if (!container) return;

    const handleResize = () => {
      const key = roomId ?? "__default__";
      if (nodes.length > 0 && autoFittedKeyRef.current !== key) {
        if (fitToNodes(nodes, false)) {
          autoFittedKeyRef.current = key;
        }
      }
      drawRef.current();
    };

    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(handleResize) : null;
    observer?.observe(container);
    window.addEventListener("orientationchange", handleResize);
    window.visualViewport?.addEventListener("resize", handleResize);
    handleResize();

    return () => {
      observer?.disconnect();
      window.removeEventListener("orientationchange", handleResize);
      window.visualViewport?.removeEventListener("resize", handleResize);
    };
  }, [fitToNodes, nodes, roomId, viewMode]);

  useEffect(() => {
    if (viewMode === "canvas") renderCanvas();
  }, [renderCanvas, viewMode]);

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect() ?? containerRef.current?.getBoundingClientRect();
    const sx = clientX - (rect?.left ?? 0);
    const sy = clientY - (rect?.top ?? 0);
    const cam = cameraRef.current;
    return {
      x: (sx - cam.x) / cam.zoom,
      y: (sy - cam.y) / cam.zoom,
      sx,
      sy,
    };
  }, []);

  const getContainerCenterWorld = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 40, y: 40 };
    const pt = screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return { x: Math.round(pt.x - 120), y: Math.round(pt.y - 90) };
  }, [screenToWorld]);

  const hitTestNode = useCallback(
    (worldX: number, worldY: number): CanvasNode | null => {
      const nonFrames = filteredNodes
        .filter((n) => n.type !== "frame")
        .sort((a, b) => b.zIndex - a.zIndex);
      for (const node of nonFrames) {
        const h = node.collapsed ? 42 : node.height;
        if (worldX >= node.x && worldX <= node.x + node.width && worldY >= node.y && worldY <= node.y + h) {
          return node;
        }
      }
      // Hit frame header pill or border/body as fallback
      const frames = filteredNodes
        .filter((n): n is FrameNodeData => n.type === "frame")
        .sort((a, b) => b.zIndex - a.zIndex);
      for (const f of frames) {
        if (worldX >= f.x && worldX <= f.x + f.width && worldY >= f.y - 18 && worldY <= f.y + f.height) {
          return f;
        }
      }
      return null;
    },
    [filteredNodes],
  );

  const startInertia = useCallback(() => {
    const step = () => {
      const vel = velocityRef.current;
      vel.vx *= 0.91;
      vel.vy *= 0.91;
      if (Math.hypot(vel.vx, vel.vy) < 0.25) {
        inertiaRafRef.current = 0;
        return;
      }
      cameraRef.current.x += vel.vx;
      cameraRef.current.y += vel.vy;
      drawRef.current();
      inertiaRafRef.current = window.requestAnimationFrame(step);
    };
    if (inertiaRafRef.current) window.cancelAnimationFrame(inertiaRafRef.current);
    inertiaRafRef.current = window.requestAnimationFrame(step);
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      if (inertiaRafRef.current) {
        window.cancelAnimationFrame(inertiaRafRef.current);
        inertiaRafRef.current = 0;
      }
      if (fitRafRef.current) {
        window.cancelAnimationFrame(fitRafRef.current);
        fitRafRef.current = 0;
      }
      const now = performance.now();
      const map = pointersRef.current;
      if (map.size === 0) {
        gestureStartTimeRef.current = now;
        maxPointersRef.current = 1;
        movedDuringGestureRef.current = false;
      } else {
        maxPointersRef.current = Math.max(maxPointersRef.current, map.size + 1);
        cancelLongPress();
        dragNodeRef.current = null;
      }
      map.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY });
      lastMoveTimeRef.current = now;
      velocityRef.current = { vx: 0, vy: 0 };

      if (map.size === 1) {
        const world = screenToWorld(e.clientX, e.clientY);
        const hit = hitTestNode(world.x, world.y);

        // Drag already-selected non-locked card directly on canvas
        if (hit && hit.id === selectedNodeId && !readOnly && !hit.locked && onPatchNode) {
          dragNodeRef.current = {
            id: hit.id,
            startWorldX: world.x,
            startWorldY: world.y,
            originX: hit.x,
            originY: hit.y,
            currentX: hit.x,
            currentY: hit.y,
            lastSyncAt: 0,
          };
          return;
        }

        if (!readOnly && !hit) {
          const startX = e.clientX;
          const startY = e.clientY;
          longPressTimerRef.current = setTimeout(() => {
            const pt = screenToWorld(startX, startY);
            setQuickAddPos({ x: Math.round(pt.x), y: Math.round(pt.y) });
            if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
              navigator.vibrate(15);
            }
          }, 480);
        }
      } else if (map.size === 2) {
        const pts = Array.from(map.values());
        const p1 = pts[0];
        const p2 = pts[1];
        if (p1 && p2) {
          lastPinchRef.current = {
            dist: Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
            cx: (p1.x + p2.x) / 2,
            cy: (p1.y + p2.y) / 2,
          };
        }
      }
    },
    [cancelLongPress, hitTestNode, onPatchNode, readOnly, screenToWorld, selectedNodeId],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const map = pointersRef.current;
      const prev = map.get(e.pointerId);
      if (!prev) return;

      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      if (Math.hypot(e.clientX - prev.startX, e.clientY - prev.startY) > 8) {
        movedDuringGestureRef.current = true;
        cancelLongPress();
      }
      map.set(e.pointerId, { ...prev, x: e.clientX, y: e.clientY });

      const now = performance.now();
      const dt = Math.max(1, now - lastMoveTimeRef.current);
      lastMoveTimeRef.current = now;

      if (map.size === 1) {
        const drag = dragNodeRef.current;
        if (drag && movedDuringGestureRef.current) {
          const world = screenToWorld(e.clientX, e.clientY);
          drag.currentX = Math.round(drag.originX + (world.x - drag.startWorldX));
          drag.currentY = Math.round(drag.originY + (world.y - drag.startWorldY));
          drawRef.current();
          if (now - drag.lastSyncAt >= 64) {
            drag.lastSyncAt = now;
            onPatchNode?.(drag.id, { x: drag.currentX, y: drag.currentY });
          }
          return;
        }
        if (!drag) {
          cameraRef.current.x += dx;
          cameraRef.current.y += dy;
          velocityRef.current = { vx: (dx / dt) * 16, vy: (dy / dt) * 16 };
          drawRef.current();
        }
      } else if (map.size === 2) {
        const pts = Array.from(map.values());
        const p1 = pts[0];
        const p2 = pts[1];
        const prevPinch = lastPinchRef.current;
        if (p1 && p2 && prevPinch) {
          const dist = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
          const cx = (p1.x + p2.x) / 2;
          const cy = (p1.y + p2.y) / 2;
          const rect = canvasRef.current?.getBoundingClientRect();
          const anchorX = cx - (rect?.left ?? 0);
          const anchorY = cy - (rect?.top ?? 0);

          const scale = dist / prevPinch.dist;
          const cam = cameraRef.current;
          const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, cam.zoom * scale));
          const ratio = nextZoom / cam.zoom;
          cam.x = anchorX - (anchorX - cam.x) * ratio + (cx - prevPinch.cx);
          cam.y = anchorY - (anchorY - cam.y) * ratio + (cy - prevPinch.cy);
          cam.zoom = nextZoom;

          lastPinchRef.current = { dist, cx, cy };
          drawRef.current();
        }
      }
    },
    [cancelLongPress, onPatchNode, screenToWorld],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      cancelLongPress();
      const map = pointersRef.current;
      map.delete(e.pointerId);

      if (map.size < 2) {
        lastPinchRef.current = null;
      }

      if (map.size === 0) {
        const drag = dragNodeRef.current;
        dragNodeRef.current = null;
        if (drag && movedDuringGestureRef.current) {
          onPatchNode?.(drag.id, {
            x: drag.currentX,
            y: drag.currentY,
            updatedAt: Date.now(),
          });
          setMoveHintActive(false);
          return;
        }

        const elapsed = performance.now() - gestureStartTimeRef.current;
        const maxP = maxPointersRef.current;
        const moved = movedDuringGestureRef.current;

        if (!moved && elapsed < 340) {
          if (maxP === 2) {
            onUndo?.();
            flashToast("Undo");
          } else if (maxP === 3) {
            onRedo?.();
            flashToast("Redo");
          } else if (maxP === 1) {
            const world = screenToWorld(e.clientX, e.clientY);
            const hit = hitTestNode(world.x, world.y);
            if (hit) {
              const now = performance.now();
              const isDoubleTap =
                lastTapRef.current?.id === hit.id && now - lastTapRef.current.time < 320;
              lastTapRef.current = { id: hit.id, time: now };
              setSelectedNodeId(hit.id);
              setShowColorPicker(false);
              onSelectNode?.(hit);
              if (isDoubleTap) {
                setEditingNodeId(hit.id);
              }
            } else {
              lastTapRef.current = null;
              setSelectedNodeId(null);
              setShowColorPicker(false);
              setMoveHintActive(false);
            }
          }
        } else if (moved && maxP === 1) {
          startInertia();
        }
      }
    },
    [
      cancelLongPress,
      flashToast,
      hitTestNode,
      onPatchNode,
      onRedo,
      onSelectNode,
      onUndo,
      screenToWorld,
      startInertia,
    ],
  );

  const handleSmartAutoOrganize = useCallback(() => {
    if (onAutoArrange) {
      onAutoArrange();
      flashToast("Organized");
      window.setTimeout(() => fitView(), 60);
      return;
    }
    if (onAutoOrganize) {
      onAutoOrganize();
      flashToast("Organized");
      window.setTimeout(() => fitView(), 60);
      return;
    }
    if (!onPatchNode || readOnly || nodes.length === 0) return;
    const contentNodes = nodes.filter((n) => n.type !== "frame");
    const patches = autoArrangeGrid(contentNodes, 28);
    const now = Date.now();
    for (const p of patches) {
      onPatchNode(p.id, { x: p.x, y: p.y, updatedAt: now });
    }
    flashToast("Organized");
    window.setTimeout(() => fitView(), 60);
  }, [fitView, flashToast, nodes, onAutoArrange, onAutoOrganize, onPatchNode, readOnly]);

  const handleCameraPhotoChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      const targetPos = quickAddPos ?? getContainerCenterWorld();
      setQuickAddPos(null);
      try {
        flashToast("Optimizing photo…");
        const { blob, dataUrl, width, height } = await resizeFileToWebpBlob(file);
        let blobHash: string | undefined;
        let finalSrc = dataUrl;
        if (blobStore) {
          const webpFile = new File([blob], file.name.replace(/\.[^.]+$/, ".webp"), {
            type: "image/webp",
          });
          const stored = await blobStore.putFile(webpFile);
          blobHash = stored.hash;
          finalSrc = "";
        }
        if (onAddRichNode) {
          onAddRichNode("image", targetPos.x, targetPos.y, {
            title: file.name.replace(/\.[^.]+$/, "") || "Photo",
            fileName: file.name,
            blobHash,
            src: finalSrc,
            naturalWidth: width,
            naturalHeight: height,
          });
          flashToast("Photo added");
        } else {
          onQuickAdd?.("sticky", targetPos.x, targetPos.y);
          flashToast("Photo saved (text card)");
        }
      } catch {
        flashToast("Could not read photo");
      }
    },
    [blobStore, flashToast, getContainerCenterWorld, onAddRichNode, onQuickAdd, quickAddPos],
  );

  const toggleVoiceRecording = useCallback(() => {
    if (voiceRecording) {
      setVoiceRecording(false);
      try {
        speechRef.current?.stop();
      } catch {
        // Ignore already-stopped recognition
      }
      speechRef.current = null;
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = typeof navigator !== "undefined" ? navigator.language || "en-US" : "en-US";
    rec.onresult = (event) => {
      const parts: string[] = [];
      for (let i = 0; i < event.results.length; i += 1) {
        const t = event.results[i]?.[0]?.transcript;
        if (t) parts.push(t);
      }
      setVoiceText(parts.join(" "));
    };
    rec.onerror = () => setVoiceRecording(false);
    rec.onend = () => setVoiceRecording(false);
    speechRef.current = rec;
    setVoiceRecording(true);
    try {
      rec.start();
    } catch {
      setVoiceRecording(false);
    }
  }, [voiceRecording]);

  const handleCommitVoiceDump = useCallback(() => {
    const text = voiceText.trim();
    if (!text) return;
    const targetPos = quickAddPos ?? getContainerCenterWorld();
    if (voiceRecording) {
      try {
        speechRef.current?.stop();
      } catch {
        // ignore
      }
      setVoiceRecording(false);
    }
    if (onAddRichNode) {
      onAddRichNode("voice", targetPos.x, targetPos.y, {
        title: "Voice Note",
        text,
      });
    } else {
      onQuickAdd?.("sticky", targetPos.x, targetPos.y);
    }
    setVoiceText("");
    setVoiceModalOpen(false);
    setQuickAddPos(null);
    flashToast("Voice note added");
  }, [flashToast, getContainerCenterWorld, onAddRichNode, onQuickAdd, quickAddPos, voiceRecording, voiceText]);

  const handleCalcKey = useCallback(
    (node: MiniAppNodeData, key: string) => {
      if (readOnly || !onPatchNode) return;
      const curExpr = String(node.state.expr ?? "");
      const curHistory = Array.isArray(node.state.history) ? (node.state.history as string[]) : [];
      if (key === "C") {
        onPatchNode(node.id, {
          state: { ...node.state, expr: "", result: "0" },
          updatedAt: Date.now(),
        } as Partial<CanvasNode>);
        return;
      }
      if (key === "⌫") {
        const nextExpr = curExpr.slice(0, -1);
        onPatchNode(node.id, {
          state: { ...node.state, expr: nextExpr, result: nextExpr ? evalSafeMath(nextExpr) : "0" },
          updatedAt: Date.now(),
        } as Partial<CanvasNode>);
        return;
      }
      if (key === "=") {
        const res = evalSafeMath(curExpr || String(node.state.result ?? "0"));
        const nextHistory =
          curExpr && res !== "Err" ? [`${curExpr} = ${res}`, ...curHistory].slice(0, 6) : curHistory;
        onPatchNode(node.id, {
          state: { ...node.state, expr: res === "Err" ? curExpr : res, result: res, history: nextHistory },
          updatedAt: Date.now(),
        } as Partial<CanvasNode>);
        return;
      }
      const nextExpr = `${curExpr}${key}`;
      const preview = /[0-9)]$/.test(nextExpr) ? evalSafeMath(nextExpr) : String(node.state.result ?? "0");
      onPatchNode(node.id, {
        state: { ...node.state, expr: nextExpr, result: preview === "Err" ? String(node.state.result ?? "0") : preview },
        updatedAt: Date.now(),
      } as Partial<CanvasNode>);
    },
    [onPatchNode, readOnly],
  );

  const handleJumpToFrame = useCallback(
    (frame: FrameNodeData) => {
      setViewMode("canvas");
      setSelectedNodeId(frame.id);
      window.setTimeout(() => {
        fitToNodes([frame], true);
      }, 40);
    },
    [fitToNodes],
  );

  const canAddAny = !readOnly && Boolean(onQuickAdd || onAddRichNode);

  return (
    <div className="flex flex-col h-full w-full min-h-0 bg-[var(--vc-bg)] text-[var(--vc-text)]">
      {/* Hidden native camera file input for Quick-Add Photo */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleCameraPhotoChange}
        className="hidden"
        aria-label="Capture photo for board"
      />

      {/* Search + 3-Way View Switcher + Organize */}
      <div className="shrink-0 space-y-2 px-3 py-2 border-b border-[var(--vc-border)] bg-[var(--vc-surface)]">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-4 h-4 text-[var(--vc-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search cards offline…"
              aria-label="Search cards offline"
              className="w-full min-h-[40px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] pl-9 pr-8 text-sm text-[var(--vc-text)] placeholder:text-[var(--vc-text-muted)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-full text-[var(--vc-text-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {!readOnly && (onAutoArrange || onAutoOrganize || onPatchNode) && (
            <button
              type="button"
              onClick={handleSmartAutoOrganize}
              aria-label="Auto-organize board"
              title="Auto-organize"
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-accent)] shrink-0"
            >
              <Sparkles className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* 3-Way Segmented Switcher: Canvas · Cards · Frames */}
        <div
          role="tablist"
          aria-label="Board view mode"
          className="grid grid-cols-3 gap-1 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-0.5"
        >
          {(
            [
              { id: "canvas", label: "Canvas", Icon: LayoutGrid },
              { id: "cards", label: `Cards (${filteredNodes.length})`, Icon: List },
              { id: "frames", label: `Frames (${frameNodes.length})`, Icon: Layers },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setViewMode(id)}
                className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-[var(--vc-radius-sm)] px-2 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                    : "text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Region */}
      {viewMode === "canvas" && (
        <div ref={containerRef} className="relative flex-1 min-h-0 overflow-hidden touch-none">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`block w-full h-full touch-none ${moveHintActive ? "cursor-grab" : ""}`}
            aria-label="Mobile spatial board canvas. Pan with one finger, pinch to zoom, tap card to select, double-tap to edit."
          />

          {/* Selected Card Floating Pill Bar */}
          {selectedNode && (
            <div className="absolute left-3 right-3 bottom-3 flex flex-col items-center gap-2 pointer-events-none">
              {showColorPicker && !readOnly && onPatchNode && (
                <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-[var(--vc-border-strong)] bg-[var(--vc-surface-popover)] px-3 py-2 shadow-[var(--vc-shadow-popover)]">
                  {(selectedNode.type === "frame" ? FRAME_SWATCHES : STICKY_SWATCHES).map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      aria-label={`Set color ${swatch}`}
                      onClick={() => {
                        onPatchNode(selectedNode.id, { color: swatch, updatedAt: Date.now() });
                        setShowColorPicker(false);
                      }}
                      className={`h-7 w-7 rounded-full border-2 ${
                        selectedNode.color === swatch
                          ? "border-[var(--vc-text)] scale-110"
                          : "border-transparent"
                      }`}
                      style={{ backgroundColor: swatch }}
                    />
                  ))}
                </div>
              )}

              <div
                className="pointer-events-auto max-w-full inline-flex items-center gap-1 rounded-full border border-[var(--vc-border-strong)] bg-[var(--vc-surface-popover)] px-2 py-1.5 shadow-[var(--vc-shadow-popover)] overflow-x-auto"
                role="toolbar"
                aria-label="Selected card actions"
              >
                <button
                  type="button"
                  onClick={() => setEditingNodeId(selectedNode.id)}
                  className="min-h-[38px] px-3 inline-flex items-center gap-1 rounded-full bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xs font-semibold shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Edit</span>
                </button>

                {!readOnly && onPatchNode && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoveHintActive(true);
                      flashToast("Drag card to move");
                    }}
                    className={`min-h-[38px] px-2.5 inline-flex items-center gap-1 rounded-full text-xs font-medium shrink-0 ${
                      moveHintActive
                        ? "bg-[var(--vc-surface-hover)] text-[var(--vc-accent)]"
                        : "text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)]"
                    }`}
                  >
                    <Move className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Move</span>
                  </button>
                )}

                {!readOnly && onPatchNode && (
                  <button
                    type="button"
                    onClick={() => setShowColorPicker((prev) => !prev)}
                    aria-label="Change card color"
                    className="min-h-[38px] px-2.5 inline-flex items-center gap-1 rounded-full text-xs font-medium text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)] shrink-0"
                  >
                    <Palette className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Color</span>
                  </button>
                )}

                {!readOnly && onDuplicateNode && (
                  <button
                    type="button"
                    onClick={() => {
                      onDuplicateNode(selectedNode.id);
                      flashToast("Duplicated");
                    }}
                    aria-label="Duplicate card"
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-full text-[var(--vc-text)] hover:bg-[var(--vc-surface-hover)] shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}

                {!readOnly && onDeleteNode && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteNode(selectedNode.id);
                      setSelectedNodeId(null);
                      setShowColorPicker(false);
                      flashToast("Deleted");
                    }}
                    aria-label="Delete card"
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-full text-[var(--vc-danger)] hover:bg-[var(--vc-surface-hover)] shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Right-edge Floating Canvas Controls */}
          <div
            className={`absolute right-3 flex flex-col gap-2 transition-all ${
              selectedNode ? "bottom-20" : "bottom-3"
            }`}
          >
            {onUndo && (
              <button
                type="button"
                onClick={onUndo}
                aria-label="Undo"
                className="min-w-[42px] min-h-[42px] inline-flex items-center justify-center rounded-full border border-[var(--vc-border-strong)] bg-[var(--vc-surface-glass)] text-[var(--vc-text)] shadow-[var(--vc-shadow-glass)]"
              >
                <Undo2 className="w-4 h-4" />
              </button>
            )}
            {onRedo && (
              <button
                type="button"
                onClick={onRedo}
                aria-label="Redo"
                className="min-w-[42px] min-h-[42px] inline-flex items-center justify-center rounded-full border border-[var(--vc-border-strong)] bg-[var(--vc-surface-glass)] text-[var(--vc-text)] shadow-[var(--vc-shadow-glass)]"
              >
                <Redo2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={fitView}
              aria-label="Fit board to screen"
              className="min-w-[42px] min-h-[42px] inline-flex items-center justify-center rounded-full border border-[var(--vc-border-strong)] bg-[var(--vc-surface-glass)] text-[var(--vc-text)] shadow-[var(--vc-shadow-glass)]"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            {canAddAny && (
              <button
                type="button"
                onClick={() => {
                  const pt = getContainerCenterWorld();
                  setQuickAddPos(pt);
                }}
                aria-label="Quick add card"
                className="min-w-[48px] min-h-[48px] inline-flex items-center justify-center rounded-full bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] shadow-[var(--vc-shadow-popover)]"
              >
                <Plus className="w-5 h-5" />
              </button>
            )}
          </div>

          {toastMsg && (
            <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full border border-[var(--vc-border-strong)] bg-[var(--vc-surface-popover)] px-3.5 py-1 text-xs font-semibold shadow-[var(--vc-shadow-glass)]">
              {toastMsg}
            </div>
          )}
        </div>
      )}

      {/* Rich Interactive Cards Feed */}
      {viewMode === "cards" && (
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-3 pb-20 space-y-3">
          {filteredNodes.length === 0 ? (
            <div className="rounded-[var(--vc-radius-lg)] border border-dashed border-[var(--vc-border)] p-6 text-center text-sm text-[var(--vc-text-muted)]">
              No matching cards found.
            </div>
          ) : (
            filteredNodes.map((node) => (
              <article
                key={node.id}
                className="rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] p-3.5 space-y-2.5"
              >
                <header className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-3 w-3 rounded-full shrink-0"
                      style={{ backgroundColor: node.color || "var(--vc-accent)" }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold truncate">{node.title || node.type}</h3>
                      <p className="text-[10px] uppercase tracking-wider text-[var(--vc-text-muted)]">
                        {node.type}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {getNodeErrors(node.id).length > 0 && (
                      <button
                        type="button"
                        onClick={() => setEditingNodeId(node.id)}
                        title={getNodeErrors(node.id)[0]?.diagnostic.tip}
                        aria-label={`View ${getNodeErrors(node.id).length} arrow error`}
                        className="min-h-[34px] px-2 inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 text-[11px] font-semibold text-rose-500"
                      >
                        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                        <span>{getNodeErrors(node.id).length}</span>
                      </button>
                    )}
                    {!readOnly && node.type !== "frame" && (
                      <button
                        type="button"
                        onClick={() => openSendForNode(node)}
                        aria-label={`Send ${node.title || node.type} via Arrow`}
                        className="min-h-[34px] w-[34px] inline-flex items-center justify-center rounded-full border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-accent)]"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditingNodeId(node.id)}
                      aria-label={`Edit ${node.title || node.type}`}
                      className="min-h-[34px] px-2.5 inline-flex items-center gap-1 rounded-full border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[11px] font-semibold shrink-0"
                    >
                      <Pencil className="w-3 h-3" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                  </div>
                </header>

                {node.type === "sticky" && (
                  <p
                    className="rounded-[var(--vc-radius-md)] p-3 text-sm whitespace-pre-wrap"
                    style={{
                      backgroundColor: node.color || "#fde047",
                      color: isBrightHex(node.color || "#fde047") ? "#0f172a" : "#f8fafc",
                    }}
                  >
                    {node.text || "Empty note"}
                  </p>
                )}

                {node.type === "checklist" && (() => {
                  const doneCount = node.items.filter((i) => i.done).length;
                  const total = node.items.length;
                  return (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 rounded-full bg-[var(--vc-surface-elevated)] overflow-hidden">
                          <div
                            className="h-full bg-[var(--vc-success)] transition-all"
                            style={{ width: `${total ? Math.round((doneCount / total) * 100) : 0}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-mono text-[var(--vc-success)]">
                          {doneCount}/{total}
                        </span>
                      </div>
                      <div className="space-y-1">
                        {node.items.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            disabled={readOnly || !onPatchNode}
                            onClick={() => {
                              const next = node.items.map((it) =>
                                it.id === item.id ? { ...it, done: !it.done } : it,
                              );
                              onPatchNode?.(node.id, { items: next, updatedAt: Date.now() } as Partial<CanvasNode>);
                            }}
                            className="w-full min-h-[40px] flex items-center gap-2.5 rounded-[var(--vc-radius-md)] bg-[var(--vc-surface-elevated)] px-3 py-1.5 text-left text-xs disabled:opacity-70"
                          >
                            <span
                              className={`h-4 w-4 shrink-0 inline-flex items-center justify-center rounded border ${
                                item.done
                                  ? "border-[var(--vc-success)] bg-[var(--vc-success)] text-white"
                                  : "border-[var(--vc-border-strong)]"
                              }`}
                            >
                              {item.done && <Check className="w-3 h-3" />}
                            </span>
                            <span className={`flex-1 ${item.done ? "line-through text-[var(--vc-text-muted)]" : ""}`}>
                              {item.text}
                            </span>
                            {item.priority === "high" && (
                              <span className="h-2 w-2 rounded-full bg-[var(--vc-danger)]" aria-label="High priority" />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {node.type === "kanban" && (
                  <div className="space-y-2.5">
                    {node.columns.map((col, colIdx) => (
                      <div key={col.id} className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--vc-text-muted)]">
                          <span>{col.title}</span>
                          <span>{col.cards.length}</span>
                        </div>
                        {col.cards.map((card) => (
                          <div
                            key={card.id}
                            className="flex items-center gap-2 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2.5 py-2 text-xs"
                          >
                            <button
                              type="button"
                              disabled={readOnly || !onPatchNode}
                              aria-label={`Toggle ${card.title}`}
                              onClick={() => {
                                const nextCols = node.columns.map((c) =>
                                  c.id === col.id
                                    ? {
                                        ...c,
                                        cards: c.cards.map((k) =>
                                          k.id === card.id ? { ...k, done: !k.done } : k,
                                        ),
                                      }
                                    : c,
                                );
                                onPatchNode?.(node.id, { columns: nextCols, updatedAt: Date.now() } as Partial<CanvasNode>);
                              }}
                              className={`h-5 w-5 shrink-0 inline-flex items-center justify-center rounded border ${
                                card.done
                                  ? "border-[var(--vc-success)] bg-[var(--vc-success)] text-white"
                                  : "border-[var(--vc-border-strong)]"
                              }`}
                            >
                              {card.done && <Check className="w-3 h-3" />}
                            </button>
                            <span className={`flex-1 min-w-0 truncate ${card.done ? "line-through text-[var(--vc-text-muted)]" : ""}`}>
                              {card.title}
                            </span>
                            {!readOnly && onPatchNode && colIdx > 0 && (
                              <button
                                type="button"
                                aria-label={`Move ${card.title} to previous column`}
                                onClick={() => {
                                  const nextCols = node.columns.map((c, idx) => {
                                    if (idx === colIdx) {
                                      return { ...c, cards: c.cards.filter((k) => k.id !== card.id) };
                                    }
                                    if (idx === colIdx - 1) {
                                      return { ...c, cards: [...c.cards, card] };
                                    }
                                    return c;
                                  });
                                  onPatchNode(node.id, { columns: nextCols, updatedAt: Date.now() } as Partial<CanvasNode>);
                                }}
                                className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded bg-[var(--vc-surface)] text-[var(--vc-text-muted)]"
                              >
                                <ChevronLeft className="w-4 h-4" />
                              </button>
                            )}
                            {!readOnly && onPatchNode && colIdx < node.columns.length - 1 && (
                              <button
                                type="button"
                                aria-label={`Move ${card.title} to next column`}
                                onClick={() => {
                                  const nextCols = node.columns.map((c, idx) => {
                                    if (idx === colIdx) {
                                      return { ...c, cards: c.cards.filter((k) => k.id !== card.id) };
                                    }
                                    if (idx === colIdx + 1) {
                                      return { ...c, cards: [...c.cards, card] };
                                    }
                                    return c;
                                  });
                                  onPatchNode(node.id, { columns: nextCols, updatedAt: Date.now() } as Partial<CanvasNode>);
                                }}
                                className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded bg-[var(--vc-surface)] text-[var(--vc-accent)]"
                              >
                                <ChevronRight className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}

                {node.type === "markdown" && (
                  <div className="rounded-[var(--vc-radius-md)] bg-[var(--vc-surface-elevated)] p-3">
                    <SafeMarkdownView markdown={node.markdown} />
                  </div>
                )}

                {node.type === "image" && (
                  <div className="space-y-1.5">
                    <ResolvedCardImage node={node} blobStore={blobStore} className="w-full max-h-56" />
                    {node.caption && (
                      <p className="text-xs text-[var(--vc-text-muted)]">{node.caption}</p>
                    )}
                  </div>
                )}

                {node.type === "code" && (
                  <div className="rounded-[var(--vc-radius-md)] bg-[#0d1117] p-3 text-xs font-mono text-slate-200 space-y-2 overflow-x-auto">
                    <div className="text-[10px] uppercase tracking-wider text-sky-400">
                      {node.language}
                    </div>
                    <pre className="whitespace-pre-wrap">{node.code.slice(0, 320)}</pre>
                  </div>
                )}

                {node.type === "miniapp" && node.appKind === "calculator" && (
                  <div className="space-y-2">
                    <div className="rounded-[var(--vc-radius-md)] bg-[var(--vc-surface-elevated)] p-3 text-right font-mono">
                      <div className="text-[11px] text-[var(--vc-text-muted)] truncate">
                        {String(node.state.expr || "0")}
                      </div>
                      <div className="text-2xl font-bold">{String(node.state.result ?? "0")}</div>
                    </div>
                    {!readOnly && onPatchNode && (
                      <div className="grid grid-cols-4 gap-1.5">
                        {["7", "8", "9", "/", "4", "5", "6", "*", "1", "2", "3", "-", "C", "0", "=", "+"].map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => handleCalcKey(node, k)}
                            className={`min-h-[38px] rounded-[var(--vc-radius-sm)] font-mono text-sm font-semibold ${
                              k === "="
                                ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                                : k === "C"
                                  ? "bg-[var(--vc-surface-elevated)] text-[var(--vc-danger)]"
                                  : "bg-[var(--vc-surface-elevated)] text-[var(--vc-text)]"
                            }`}
                          >
                            {k}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {node.type === "miniapp" && node.appKind === "counter" && (
                  <div className="flex items-center justify-between rounded-[var(--vc-radius-md)] bg-[var(--vc-surface-elevated)] px-3 py-2.5">
                    <button
                      type="button"
                      disabled={readOnly || !onPatchNode}
                      onClick={() =>
                        onPatchNode?.(node.id, {
                          state: { ...node.state, count: Number(node.state.count ?? 0) - 1 },
                          updatedAt: Date.now(),
                        } as Partial<CanvasNode>)
                      }
                      className="min-w-[44px] min-h-[40px] rounded-[var(--vc-radius-md)] bg-[var(--vc-surface)] font-bold"
                    >
                      −1
                    </button>
                    <div className="text-center">
                      <div className="text-2xl font-bold font-mono">{Number(node.state.count ?? 0)}</div>
                      <div className="text-[10px] text-[var(--vc-text-muted)]">
                        Target {Number(node.state.target ?? 10)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={readOnly || !onPatchNode}
                      onClick={() =>
                        onPatchNode?.(node.id, {
                          state: { ...node.state, count: Number(node.state.count ?? 0) + 1 },
                          updatedAt: Date.now(),
                        } as Partial<CanvasNode>)
                      }
                      className="min-w-[44px] min-h-[40px] rounded-[var(--vc-radius-md)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] font-bold"
                    >
                      +1
                    </button>
                  </div>
                )}

                {node.type === "miniapp" && node.appKind === "slider" && (() => {
                  const params = Array.isArray(node.state?.params)
                    ? (node.state.params as SliderParam[])
                    : [];
                  return (
                    <div className="space-y-2.5">
                      {params.length === 0 ? (
                        <p className="text-xs text-[var(--vc-text-muted)]">No parameters yet — tap Edit to add one.</p>
                      ) : (
                        params.map((p) => (
                          <div key={p.id} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium truncate">{p.label || p.name}</span>
                              <span className="font-mono text-[var(--vc-accent)]">
                                {p.value}
                                {p.unit ? ` ${p.unit}` : ""}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={p.min}
                              max={p.max}
                              step={p.step || 1}
                              value={p.value}
                              disabled={readOnly}
                              aria-label={`${p.label || p.name} slider`}
                              onChange={(e) => {
                                const nextVal = Number(e.target.value);
                                const nextParams = params.map((item) =>
                                  item.id === p.id ? { ...item, value: nextVal } : item,
                                );
                                onPatchNode?.(node.id, {
                                  state: { ...node.state, params: nextParams },
                                  updatedAt: Date.now(),
                                } as Partial<CanvasNode>);
                                updateVariable(p.name, nextVal, node.id);
                              }}
                              className="w-full accent-[var(--vc-accent)]"
                            />
                          </div>
                        ))
                      )}
                    </div>
                  );
                })()}

                {node.type === "miniapp" &&
                  node.appKind !== "calculator" &&
                  node.appKind !== "counter" &&
                  node.appKind !== "slider" && (
                    <div className="rounded-[var(--vc-radius-md)] bg-[var(--vc-surface-elevated)] px-3 py-2.5 text-sm font-mono">
                      {getNodePreviewText(node)}
                    </div>
                  )}

                {node.type === "gantt" && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-[var(--vc-text-muted)]">
                      <span>{node.tasks.length} tasks</span>
                      <span className="font-mono text-sky-400">
                        {node.tasks.length > 0
                          ? `${Math.round(node.tasks.reduce((sum, t) => sum + t.progress, 0) / node.tasks.length)}% avg`
                          : "0% avg"}
                      </span>
                    </div>
                    {node.tasks.slice(0, 4).map((task) => (
                      <div key={task.id} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-medium">{task.title}</span>
                          <span className="font-mono text-[10px] text-[var(--vc-text-muted)] shrink-0">
                            {task.progress}%
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-[var(--vc-surface-elevated)] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.max(0, Math.min(100, task.progress))}%`,
                              backgroundColor: task.color || "#38bdf8",
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {node.type === "table" && (
                  <div className="overflow-x-auto overscroll-contain rounded-[var(--vc-radius-md)] border border-[var(--vc-border)]">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-[var(--vc-surface-elevated)]">
                          {node.columns.slice(0, 4).map((col) => (
                            <th key={col.id} className="px-2 py-1.5 text-left font-semibold text-emerald-400 whitespace-nowrap">
                              {col.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {node.rows.slice(0, 4).map((row) => (
                          <tr key={row.id} className="border-t border-[var(--vc-border)]">
                            {node.columns.slice(0, 4).map((col) => (
                              <td key={col.id} className="px-2 py-1.5 truncate max-w-[120px]">
                                {String(row.cells[col.id] ?? "")}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {node.type === "chart" && (() => {
                  const maxVal = Math.max(1, ...node.series.map((p) => Math.abs(p.value)));
                  return (
                    <div className="space-y-2">
                      {node.chartKind === "kpi" ? (
                        <div className="rounded-[var(--vc-radius-md)] bg-[var(--vc-surface-elevated)] p-3 flex items-baseline justify-between">
                          <span className="text-2xl font-bold font-mono">
                            {node.series[node.series.length - 1]?.value ?? 0}
                            {node.unit ?? ""}
                          </span>
                          {node.targetValue !== undefined && (
                            <span className="text-[11px] text-[var(--vc-text-muted)]">
                              Target {node.targetValue}
                              {node.unit ?? ""}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-end gap-1.5 h-16 px-2 pt-2 rounded-[var(--vc-radius-md)] bg-[var(--vc-surface-elevated)]">
                          {node.series.slice(0, 6).map((pt) => (
                            <div key={pt.id} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                              <div
                                className="w-full rounded-t"
                                style={{
                                  height: `${Math.max(12, Math.round((Math.abs(pt.value) / maxVal) * 44))}px`,
                                  backgroundColor: pt.color || "#8b5cf6",
                                }}
                              />
                              <span className="text-[9px] text-[var(--vc-text-muted)] truncate max-w-full">
                                {pt.label}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {node.type === "mindmap" && (
                  <div className="flex flex-wrap gap-1.5">
                    {node.branches.slice(0, 8).map((b) => (
                      <span
                        key={b.id}
                        className="px-2 py-1 rounded-full text-[11px] font-medium border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)]"
                        style={b.parentId === null ? { borderColor: "#ec4899", color: "#ec4899" } : undefined}
                      >
                        {b.text}
                      </span>
                    ))}
                  </div>
                )}

                {node.type === "decision" && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          node.status === "approved"
                            ? "bg-emerald-500/15 text-emerald-500"
                            : node.status === "rejected"
                              ? "bg-rose-500/15 text-rose-500"
                              : node.status === "review"
                                ? "bg-sky-500/15 text-sky-500"
                                : "bg-amber-500/15 text-amber-500"
                        }`}
                      >
                        {node.status}
                      </span>
                      <span className="text-[11px] text-[var(--vc-text-muted)]">
                        {node.options.length} options{node.stamp ? " · Signed" : ""}
                      </span>
                    </div>
                    {node.summary && (
                      <p className="text-xs text-[var(--vc-text-muted)] line-clamp-2">{node.summary}</p>
                    )}
                  </div>
                )}

                {(node.type === "pdf" || node.type === "video" || node.type === "frame") && (
                  <p className="text-xs text-[var(--vc-text-muted)]">{getNodePreviewText(node)}</p>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {/* Presentation Frames Jump View */}
      {viewMode === "frames" && (
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain p-3 pb-20 space-y-2.5">
          {frameNodes.length === 0 ? (
            <div className="rounded-[var(--vc-radius-xl)] border border-dashed border-[var(--vc-border)] p-6 text-center space-y-3">
              <p className="text-sm text-[var(--vc-text-muted)]">No presentation frames yet.</p>
              {!readOnly && onAddRichNode && (
                <button
                  type="button"
                  onClick={() => {
                    const pt = getContainerCenterWorld();
                    onAddRichNode("frame", pt.x, pt.y, { title: "Frame 1" });
                  }}
                  className="min-h-[44px] px-4 inline-flex items-center gap-1.5 rounded-full bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xs font-semibold"
                >
                  <Frame className="w-4 h-4" />
                  <span>Add Frame</span>
                </button>
              )}
            </div>
          ) : (
            frameNodes.map((frame, idx) => {
              const insideCount = nodes.filter(
                (n) =>
                  n.type !== "frame" &&
                  n.x >= frame.x - 20 &&
                  n.x + n.width <= frame.x + frame.width + 20 &&
                  n.y >= frame.y - 20 &&
                  n.y + n.height <= frame.y + frame.height + 20,
              ).length;
              return (
                <button
                  key={frame.id}
                  type="button"
                  onClick={() => handleJumpToFrame(frame)}
                  className="w-full min-h-[68px] rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-4 py-3 flex items-center gap-3 text-left hover:bg-[var(--vc-surface-hover)]"
                >
                  <span
                    className="h-10 w-10 rounded-[var(--vc-radius-md)] inline-flex items-center justify-center font-mono text-sm font-bold shrink-0"
                    style={{
                      backgroundColor: rgbaWithAlpha(frame.color || "#38bdf8", 0.18, "rgba(56,189,248,0.18)"),
                      color: frame.color && frame.color !== "#1e293b" ? frame.color : "var(--vc-accent)",
                    }}
                  >
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold truncate">{frame.title || `Frame ${idx + 1}`}</div>
                    <div className="text-[11px] text-[var(--vc-text-muted)]">
                      {insideCount} card{insideCount === 1 ? "" : "s"} · {frame.aspectRatio}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--vc-text-muted)] shrink-0" />
                </button>
              );
            })
          )}
        </div>
      )}

      {/* Rich Editable Bottom Sheet for ALL 10 Node Types */}
      <MobileBottomSheet
        open={editingNode !== null}
        title={editingNode?.title || editingNode?.type || "Card"}
        subtitle={editingNode ? `${editingNode.type} • ${editingNode.tags.join(", ") || "No tags"}` : undefined}
        onClose={() => setEditingNodeId(null)}
      >
        {editingNode && (
          <div className="space-y-4 text-sm pb-2">
            {/* Common Title */}
            {onPatchNode && !readOnly && (
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--vc-text-muted)]">Title</span>
                <input
                  type="text"
                  value={editingNode.title}
                  onChange={(e) =>
                    onPatchNode(editingNode.id, { title: e.target.value, updatedAt: Date.now() })
                  }
                  className="w-full min-h-[44px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 text-sm"
                />
              </label>
            )}

            {/* 1. STICKY */}
            {editingNode.type === "sticky" && (
              <div className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[var(--vc-text-muted)]">Note</span>
                  <textarea
                    rows={5}
                    readOnly={readOnly || !onPatchNode}
                    value={editingNode.text}
                    onChange={(e) =>
                      onPatchNode?.(editingNode.id, {
                        text: e.target.value,
                        updatedAt: Date.now(),
                      } as Partial<CanvasNode>)
                    }
                    className="w-full rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3 text-sm"
                  />
                </label>

                {!readOnly && onPatchNode && (
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[var(--vc-text-muted)]">Color</span>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      {STICKY_SWATCHES.map((swatch) => (
                        <button
                          key={swatch}
                          type="button"
                          aria-label={`Select sticky color ${swatch}`}
                          onClick={() =>
                            onPatchNode(editingNode.id, { color: swatch, updatedAt: Date.now() })
                          }
                          className={`h-9 w-9 rounded-full border-2 ${
                            editingNode.color === swatch
                              ? "border-[var(--vc-text)] scale-110"
                              : "border-transparent"
                          }`}
                          style={{ backgroundColor: swatch }}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {!readOnly && onPatchNode && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-[var(--vc-text-muted)]">Size</span>
                    {(["sm", "md", "lg"] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() =>
                          onPatchNode(editingNode.id, {
                            fontSize: sz,
                            updatedAt: Date.now(),
                          } as Partial<CanvasNode>)
                        }
                        className={`min-h-[34px] px-3 rounded-full border text-xs font-semibold uppercase ${
                          (editingNode.fontSize ?? "md") === sz
                            ? "border-[var(--vc-accent)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                            : "border-[var(--vc-border)] bg-[var(--vc-surface-elevated)]"
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 2. MARKDOWN */}
            {editingNode.type === "markdown" && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-0.5">
                    <button
                      type="button"
                      onClick={() => setMarkdownPreviewMode(false)}
                      className={`min-h-[32px] px-3 rounded-[var(--vc-radius-sm)] text-xs font-semibold ${
                        !markdownPreviewMode
                          ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                          : "text-[var(--vc-text-muted)]"
                      }`}
                    >
                      Write
                    </button>
                    <button
                      type="button"
                      onClick={() => setMarkdownPreviewMode(true)}
                      className={`min-h-[32px] px-3 rounded-[var(--vc-radius-sm)] text-xs font-semibold ${
                        markdownPreviewMode
                          ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                          : "text-[var(--vc-text-muted)]"
                      }`}
                    >
                      Preview
                    </button>
                  </div>
                </div>

                {!markdownPreviewMode && !readOnly && onPatchNode && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {[
                      { label: "H2", insert: "\n## Heading" },
                      { label: "B", insert: " **bold**" },
                      { label: "• List", insert: "\n- Item" },
                      { label: "☐ Task", insert: "\n- [ ] Task" },
                      { label: "`code`", insert: " `code`" },
                      { label: "> Quote", insert: "\n> Quote" },
                    ].map((tool) => (
                      <button
                        key={tool.label}
                        type="button"
                        onClick={() =>
                          onPatchNode(editingNode.id, {
                            markdown: `${editingNode.markdown}${tool.insert}`,
                            updatedAt: Date.now(),
                          } as Partial<CanvasNode>)
                        }
                        className="min-h-[32px] px-2.5 rounded-full border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[11px] font-semibold shrink-0"
                      >
                        {tool.label}
                      </button>
                    ))}
                  </div>
                )}

                {markdownPreviewMode ? (
                  <div className="rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3 min-h-[160px]">
                    <SafeMarkdownView markdown={editingNode.markdown} />
                  </div>
                ) : (
                  <textarea
                    rows={8}
                    readOnly={readOnly || !onPatchNode}
                    value={editingNode.markdown}
                    onChange={(e) =>
                      onPatchNode?.(editingNode.id, {
                        markdown: e.target.value,
                        updatedAt: Date.now(),
                      } as Partial<CanvasNode>)
                    }
                    className="w-full font-mono rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3 text-xs"
                  />
                )}
              </div>
            )}

            {/* 3. CHECKLIST */}
            {editingNode.type === "checklist" && (() => {
              const items = editingNode.items;
              const done = items.filter((i) => i.done).length;
              const total = items.length;
              const cyclePriority = (p?: TaskPriority): TaskPriority =>
                p === "high" ? "low" : p === "low" ? "med" : "high";
              return (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-2 rounded-full bg-[var(--vc-surface-elevated)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--vc-success)] transition-all"
                        style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }}
                      />
                    </div>
                    <span className="text-xs font-mono text-[var(--vc-success)]">
                      {done}/{total}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {items.map((item: ChecklistItem) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-2 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2.5 py-2"
                      >
                        <button
                          type="button"
                          disabled={readOnly || !onPatchNode}
                          aria-label={`Toggle ${item.text}`}
                          onClick={() => {
                            const next = items.map((it) =>
                              it.id === item.id ? { ...it, done: !it.done } : it,
                            );
                            onPatchNode?.(editingNode.id, { items: next, updatedAt: Date.now() } as Partial<CanvasNode>);
                          }}
                          className={`h-6 w-6 shrink-0 inline-flex items-center justify-center rounded border ${
                            item.done
                              ? "border-[var(--vc-success)] bg-[var(--vc-success)] text-white"
                              : "border-[var(--vc-border-strong)]"
                          }`}
                        >
                          {item.done && <Check className="w-3.5 h-3.5" />}
                        </button>
                        <span className={`flex-1 min-w-0 text-xs ${item.done ? "line-through text-[var(--vc-text-muted)]" : ""}`}>
                          {item.text}
                        </span>
                        {!readOnly && onPatchNode && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = items.map((it) =>
                                it.id === item.id ? { ...it, priority: cyclePriority(it.priority) } : it,
                              );
                              onPatchNode(editingNode.id, { items: next, updatedAt: Date.now() } as Partial<CanvasNode>);
                            }}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              item.priority === "high"
                                ? "bg-red-500/15 text-[var(--vc-danger)]"
                                : item.priority === "low"
                                  ? "bg-emerald-500/15 text-[var(--vc-success)]"
                                  : "bg-amber-500/15 text-[var(--vc-warning)]"
                            }`}
                          >
                            {item.priority ?? "med"}
                          </button>
                        )}
                        {!readOnly && onPatchNode && (
                          <button
                            type="button"
                            aria-label={`Delete ${item.text}`}
                            onClick={() => {
                              const next = items.filter((it) => it.id !== item.id);
                              onPatchNode(editingNode.id, { items: next, updatedAt: Date.now() } as Partial<CanvasNode>);
                            }}
                            className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded text-[var(--vc-text-muted)] hover:text-[var(--vc-danger)]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {!readOnly && onPatchNode && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const text = newTaskText.trim();
                        if (!text) return;
                        const next: ChecklistItem[] = [
                          ...items,
                          { id: crypto.randomUUID(), text, done: false, priority: "med" },
                        ];
                        onPatchNode(editingNode.id, { items: next, updatedAt: Date.now() } as Partial<CanvasNode>);
                        setNewTaskText("");
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={newTaskText}
                        onChange={(e) => setNewTaskText(e.target.value)}
                        placeholder="Add task item…"
                        className="flex-1 min-w-0 min-h-[42px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 text-xs"
                      />
                      <button
                        type="submit"
                        className="min-h-[42px] px-4 rounded-[var(--vc-radius-md)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xs font-semibold"
                      >
                        Add
                      </button>
                    </form>
                  )}
                </div>
              );
            })()}

            {/* 4. KANBAN */}
            {editingNode.type === "kanban" && (() => {
              const kb = editingNode as KanbanNodeData;
              const colIdx = Math.min(activeKanbanColIdx, Math.max(0, kb.columns.length - 1));
              const activeCol = kb.columns[colIdx];
              return (
                <div className="space-y-3">
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {kb.columns.map((col, idx) => (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => setActiveKanbanColIdx(idx)}
                        className={`min-h-[36px] px-3 rounded-full border text-xs font-semibold shrink-0 ${
                          idx === colIdx
                            ? "border-[var(--vc-accent)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                            : "border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text-muted)]"
                        }`}
                      >
                        {col.title} ({col.cards.length})
                      </button>
                    ))}
                  </div>

                  {activeCol && (
                    <div className="space-y-2">
                      {activeCol.cards.length === 0 ? (
                        <p className="text-xs text-[var(--vc-text-muted)] text-center py-3">
                          No cards in {activeCol.title}.
                        </p>
                      ) : (
                        activeCol.cards.map((card: KanbanCard) => (
                          <div
                            key={card.id}
                            className="flex items-center gap-2 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2.5 py-2"
                          >
                            <button
                              type="button"
                              disabled={readOnly || !onPatchNode}
                              aria-label={`Toggle ${card.title}`}
                              onClick={() => {
                                const nextCols = kb.columns.map((c) =>
                                  c.id === activeCol.id
                                    ? {
                                        ...c,
                                        cards: c.cards.map((k) =>
                                          k.id === card.id ? { ...k, done: !k.done } : k,
                                        ),
                                      }
                                    : c,
                                );
                                onPatchNode?.(kb.id, { columns: nextCols, updatedAt: Date.now() } as Partial<CanvasNode>);
                              }}
                              className={`h-5 w-5 shrink-0 inline-flex items-center justify-center rounded border ${
                                card.done
                                  ? "border-[var(--vc-success)] bg-[var(--vc-success)] text-white"
                                  : "border-[var(--vc-border-strong)]"
                              }`}
                            >
                              {card.done && <Check className="w-3 h-3" />}
                            </button>
                            <span className={`flex-1 min-w-0 text-xs ${card.done ? "line-through text-[var(--vc-text-muted)]" : ""}`}>
                              {card.title}
                            </span>
                            {!readOnly && onPatchNode && colIdx > 0 && (
                              <button
                                type="button"
                                aria-label="Move card left"
                                onClick={() => {
                                  const nextCols = kb.columns.map((c, idx) => {
                                    if (idx === colIdx) return { ...c, cards: c.cards.filter((k) => k.id !== card.id) };
                                    if (idx === colIdx - 1) return { ...c, cards: [...c.cards, card] };
                                    return c;
                                  });
                                  onPatchNode(kb.id, { columns: nextCols, updatedAt: Date.now() } as Partial<CanvasNode>);
                                }}
                                className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded bg-[var(--vc-surface)]"
                              >
                                <ChevronLeft className="w-4 h-4" />
                              </button>
                            )}
                            {!readOnly && onPatchNode && colIdx < kb.columns.length - 1 && (
                              <button
                                type="button"
                                aria-label="Move card right"
                                onClick={() => {
                                  const nextCols = kb.columns.map((c, idx) => {
                                    if (idx === colIdx) return { ...c, cards: c.cards.filter((k) => k.id !== card.id) };
                                    if (idx === colIdx + 1) return { ...c, cards: [...c.cards, card] };
                                    return c;
                                  });
                                  onPatchNode(kb.id, { columns: nextCols, updatedAt: Date.now() } as Partial<CanvasNode>);
                                }}
                                className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded bg-[var(--vc-surface)] text-[var(--vc-accent)]"
                              >
                                <ChevronRight className="w-4 h-4" />
                              </button>
                            )}
                            {!readOnly && onPatchNode && (
                              <button
                                type="button"
                                aria-label={`Delete ${card.title}`}
                                onClick={() => {
                                  const nextCols = kb.columns.map((c) =>
                                    c.id === activeCol.id
                                      ? { ...c, cards: c.cards.filter((k) => k.id !== card.id) }
                                      : c,
                                  );
                                  onPatchNode(kb.id, { columns: nextCols, updatedAt: Date.now() } as Partial<CanvasNode>);
                                }}
                                className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded text-[var(--vc-text-muted)] hover:text-[var(--vc-danger)]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))
                      )}

                      {!readOnly && onPatchNode && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const text = newKanbanCardText.trim();
                            if (!text) return;
                            const nextCols = kb.columns.map((c) =>
                              c.id === activeCol.id
                                ? { ...c, cards: [...c.cards, { id: crypto.randomUUID(), title: text, done: false }] }
                                : c,
                            );
                            onPatchNode(kb.id, { columns: nextCols, updatedAt: Date.now() } as Partial<CanvasNode>);
                            setNewKanbanCardText("");
                          }}
                          className="flex gap-2"
                        >
                          <input
                            type="text"
                            value={newKanbanCardText}
                            onChange={(e) => setNewKanbanCardText(e.target.value)}
                            placeholder={`Add to ${activeCol.title}…`}
                            className="flex-1 min-w-0 min-h-[42px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 text-xs"
                          />
                          <button
                            type="submit"
                            className="min-h-[42px] px-4 rounded-[var(--vc-radius-md)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xs font-semibold"
                          >
                            Add
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* 5. CODE */}
            {editingNode.type === "code" && (() => {
              const codeNode = editingNode as CodeCellNodeData;
              return (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <FileCode2 className="w-4 h-4 text-[var(--vc-accent)]" aria-hidden="true" />
                    <label className="flex items-center gap-2 text-xs text-[var(--vc-text-muted)]">
                      <span>Language</span>
                      <select
                        disabled={readOnly || !onPatchNode}
                        value={codeNode.language}
                        onChange={(e) =>
                          onPatchNode?.(codeNode.id, {
                            language: e.target.value as CodeCellNodeData["language"],
                            updatedAt: Date.now(),
                          } as Partial<CanvasNode>)
                        }
                        className="min-h-[36px] rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2 text-xs text-[var(--vc-text)]"
                      >
                        <option value="javascript">JavaScript</option>
                        <option value="typescript">TypeScript</option>
                        <option value="python">Python</option>
                        <option value="json">JSON</option>
                      </select>
                    </label>
                  </div>
                  <textarea
                    rows={8}
                    readOnly={readOnly || !onPatchNode}
                    value={codeNode.code}
                    onChange={(e) =>
                      onPatchNode?.(codeNode.id, {
                        code: e.target.value,
                        updatedAt: Date.now(),
                      } as Partial<CanvasNode>)
                    }
                    className="w-full rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[#0d1117] p-3 font-mono text-xs text-slate-100"
                  />
                  {codeNode.lastOutput && (
                    <div className="rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[#0d1117] p-2.5 text-xs font-mono text-emerald-400">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] uppercase tracking-wider text-slate-400">Output</span>
                        {!readOnly && onPatchNode && (
                          <button
                            type="button"
                            onClick={() =>
                              onPatchNode(codeNode.id, { lastOutput: "", updatedAt: Date.now() } as Partial<CanvasNode>)
                            }
                            className="text-[10px] text-slate-400 underline"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      <pre className="whitespace-pre-wrap">{codeNode.lastOutput}</pre>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* 6. MINIAPP */}
            {editingNode.type === "miniapp" && (() => {
              const ma = editingNode as MiniAppNodeData;
              if (ma.appKind === "calculator") {
                const history = Array.isArray(ma.state.history) ? (ma.state.history as string[]) : [];
                return (
                  <div className="space-y-3">
                    <div className="rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3 text-right font-mono">
                      <div className="text-xs text-[var(--vc-text-muted)] truncate min-h-[16px]">
                        {String(ma.state.expr || "")}
                      </div>
                      <div className="text-3xl font-bold">{String(ma.state.result ?? "0")}</div>
                    </div>
                    {!readOnly && onPatchNode && (
                      <div className="grid grid-cols-4 gap-2">
                        {[
                          "C", "(", ")", "⌫",
                          "7", "8", "9", "/",
                          "4", "5", "6", "*",
                          "1", "2", "3", "-",
                          "0", ".", "=", "+",
                        ].map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => handleCalcKey(ma, k)}
                            className={`min-h-[46px] rounded-[var(--vc-radius-md)] font-mono text-base font-semibold ${
                              k === "="
                                ? "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                                : k === "C"
                                  ? "bg-[var(--vc-surface-elevated)] text-[var(--vc-danger)] border border-[var(--vc-border)]"
                                  : "bg-[var(--vc-surface-elevated)] text-[var(--vc-text)] border border-[var(--vc-border)]"
                            }`}
                          >
                            {k}
                          </button>
                        ))}
                      </div>
                    )}
                    {history.length > 0 && (
                      <div className="space-y-1 text-xs font-mono text-[var(--vc-text-muted)]">
                        {history.slice(0, 4).map((h, i) => (
                          <div key={i} className="truncate">{h}</div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }

              if (ma.appKind === "timer") {
                const baseDur = Number(ma.state.durationSec ?? 1500);
                const shown = timerRemainingSec ?? baseDur;
                return (
                  <div className="space-y-3 text-center">
                    <div className="rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] py-6 font-mono text-5xl font-bold tracking-tight">
                      {formatDuration(shown)}
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setTimerRunning((r) => !r)}
                        className="min-h-[44px] px-5 inline-flex items-center gap-2 rounded-full bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] font-semibold text-sm"
                      >
                        {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                        <span>{timerRunning ? "Pause" : "Start"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTimerRunning(false);
                          setTimerRemainingSec(baseDur);
                        }}
                        aria-label="Reset timer"
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)]"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    </div>
                    {!readOnly && onPatchNode && (
                      <div className="flex items-center justify-center gap-1.5 flex-wrap">
                        {[300, 900, 1500, 2700].map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => {
                              setTimerRunning(false);
                              setTimerRemainingSec(sec);
                              onPatchNode(ma.id, {
                                state: { ...ma.state, durationSec: sec },
                                updatedAt: Date.now(),
                              } as Partial<CanvasNode>);
                            }}
                            className={`min-h-[34px] px-3 rounded-full border text-xs font-semibold ${
                              baseDur === sec
                                ? "border-[var(--vc-accent)] text-[var(--vc-accent)] bg-[var(--vc-surface-elevated)]"
                                : "border-[var(--vc-border)] text-[var(--vc-text-muted)]"
                            }`}
                          >
                            {Math.round(sec / 60)}m
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }

              if (ma.appKind === "counter") {
                const count = Number(ma.state.count ?? 0);
                const target = Math.max(1, Number(ma.state.target ?? 10));
                const pct = Math.min(100, Math.max(0, Math.round((count / target) * 100)));
                return (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3 rounded-[var(--vc-radius-xl)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-4">
                      <button
                        type="button"
                        disabled={readOnly || !onPatchNode}
                        onClick={() =>
                          onPatchNode?.(ma.id, {
                            state: { ...ma.state, count: count - 1 },
                            updatedAt: Date.now(),
                          } as Partial<CanvasNode>)
                        }
                        className="min-w-[56px] min-h-[56px] rounded-[var(--vc-radius-lg)] bg-[var(--vc-surface)] border border-[var(--vc-border)] text-xl font-bold"
                      >
                        −1
                      </button>
                      <div className="text-center">
                        <div className="text-4xl font-extrabold font-mono">{count}</div>
                        <div className="text-xs text-[var(--vc-text-muted)]">/ {target} ({pct}%)</div>
                      </div>
                      <button
                        type="button"
                        disabled={readOnly || !onPatchNode}
                        onClick={() =>
                          onPatchNode?.(ma.id, {
                            state: { ...ma.state, count: count + 1 },
                            updatedAt: Date.now(),
                          } as Partial<CanvasNode>)
                        }
                        className="min-w-[56px] min-h-[56px] rounded-[var(--vc-radius-lg)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xl font-bold"
                      >
                        +1
                      </button>
                    </div>
                    <div className="h-2.5 rounded-full bg-[var(--vc-surface-elevated)] overflow-hidden">
                      <div className="h-full bg-[var(--vc-success)] transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    {!readOnly && onPatchNode && (
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs text-[var(--vc-text-muted)]">
                          <span>Target</span>
                          <input
                            type="number"
                            min={1}
                            value={target}
                            onChange={(e) =>
                              onPatchNode(ma.id, {
                                state: { ...ma.state, target: Math.max(1, Number(e.target.value) || 1) },
                                updatedAt: Date.now(),
                              } as Partial<CanvasNode>)
                            }
                            className="w-20 min-h-[36px] rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2 text-xs font-mono text-[var(--vc-text)]"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            onPatchNode(ma.id, {
                              state: { ...ma.state, count: 0 },
                              updatedAt: Date.now(),
                            } as Partial<CanvasNode>)
                          }
                          className="min-h-[36px] px-3 rounded-full border border-[var(--vc-border)] text-xs"
                        >
                          Reset
                        </button>
                      </div>
                    )}
                  </div>
                );
              }

              if (ma.appKind === "slider") {
                const params = Array.isArray(ma.state?.params)
                  ? (ma.state.params as SliderParam[])
                  : [];
                return (
                  <div className="space-y-3">
                    {params.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold">{p.label || p.name}</span>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-mono text-[var(--vc-text-muted)]">{`{{${p.name}}}`}</span>
                            {!readOnly && (
                              <button
                                type="button"
                                aria-label={`Send ${p.name} via Arrow`}
                                onClick={() =>
                                  openSendViaArrow({
                                    nodeId: ma.id,
                                    nodeType: "miniapp",
                                    kind: "variable",
                                    label: p.label || p.name,
                                    rawValue: p.value,
                                    numericValue: p.value,
                                    suggestedVarName: p.name,
                                  })
                                }
                                className="min-h-[28px] w-[28px] inline-flex items-center justify-center rounded-md border border-[var(--vc-border)] text-[var(--vc-accent)]"
                              >
                                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                            {!readOnly && (
                              <button
                                type="button"
                                aria-label={`Remove ${p.name}`}
                                onClick={() =>
                                  onPatchNode?.(ma.id, {
                                    state: { ...ma.state, params: params.filter((x) => x.id !== p.id) },
                                    updatedAt: Date.now(),
                                  } as Partial<CanvasNode>)
                                }
                                className="min-h-[28px] w-[28px] inline-flex items-center justify-center rounded-md text-[var(--vc-danger)]"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                        <input
                          type="range"
                          min={p.min}
                          max={p.max}
                          step={p.step || 1}
                          value={p.value}
                          disabled={readOnly}
                          aria-label={`${p.label || p.name} range`}
                          onChange={(e) => {
                            const nextVal = Number(e.target.value);
                            const nextParams = params.map((item) =>
                              item.id === p.id ? { ...item, value: nextVal } : item,
                            );
                            onPatchNode?.(ma.id, {
                              state: { ...ma.state, params: nextParams },
                              updatedAt: Date.now(),
                            } as Partial<CanvasNode>);
                            updateVariable(p.name, nextVal, ma.id);
                          }}
                          className="w-full accent-[var(--vc-accent)]"
                        />
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            value={p.value}
                            step={p.step || 1}
                            disabled={readOnly}
                            aria-label={`${p.label || p.name} value`}
                            onChange={(e) => {
                              const nextVal = Number(e.target.value);
                              if (!Number.isFinite(nextVal)) return;
                              const nextParams = params.map((item) =>
                                item.id === p.id ? { ...item, value: nextVal } : item,
                              );
                              onPatchNode?.(ma.id, {
                                state: { ...ma.state, params: nextParams },
                                updatedAt: Date.now(),
                              } as Partial<CanvasNode>);
                              updateVariable(p.name, nextVal, ma.id);
                            }}
                            className="flex-1 min-h-[36px] rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-2 text-xs font-mono"
                          />
                          {p.unit && (
                            <span className="text-xs font-mono text-[var(--vc-text-muted)] shrink-0">
                              {p.unit}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                    {!readOnly && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const raw = newSliderName.trim();
                          if (!raw) return;
                          const safeName = raw.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "param";
                          const next: SliderParam = {
                            id: `param-${Date.now().toString(36)}`,
                            name: safeName,
                            label: raw,
                            value: 10,
                            min: 0,
                            max: 100,
                            step: 1,
                            kind: "slider",
                          };
                          onPatchNode?.(ma.id, {
                            state: { ...ma.state, params: [...params, next] },
                            updatedAt: Date.now(),
                          } as Partial<CanvasNode>);
                          updateVariable(next.name, next.value, ma.id);
                          setNewSliderName("");
                        }}
                        className="flex gap-2"
                      >
                        <input
                          type="text"
                          value={newSliderName}
                          onChange={(e) => setNewSliderName(e.target.value)}
                          placeholder="Add parameter name…"
                          className="flex-1 min-w-0 min-h-[40px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 text-xs"
                        />
                        <button
                          type="submit"
                          className="min-h-[40px] px-3 rounded-[var(--vc-radius-md)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xs font-semibold"
                        >
                          Add
                        </button>
                      </form>
                    )}
                  </div>
                );
              }

              return (
                <div className="rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3 text-xs font-mono">
                  {ma.appKind}: {JSON.stringify(ma.state ?? {}, null, 2)}
                </div>
              );
            })()}

            {/* 7. IMAGE */}
            {editingNode.type === "image" && (() => {
              const imgNode = editingNode as ImageNodeData;
              const markers = imgNode.markers ?? [];
              return (
                <div className="space-y-3">
                  <ResolvedCardImage node={imgNode} blobStore={blobStore} className="w-full max-h-64" />
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[var(--vc-text-muted)]">Caption</span>
                    <input
                      type="text"
                      readOnly={readOnly || !onPatchNode}
                      value={imgNode.caption ?? ""}
                      onChange={(e) =>
                        onPatchNode?.(imgNode.id, {
                          caption: e.target.value,
                          updatedAt: Date.now(),
                        } as Partial<CanvasNode>)
                      }
                      className="w-full min-h-[42px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 text-xs"
                    />
                  </label>
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-[var(--vc-text-muted)]">
                      Comment Markers ({markers.length})
                    </span>
                    {markers.map((m: ImageCommentMarker) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 py-2 text-xs"
                      >
                        <span className="min-w-0 flex-1">{m.text}</span>
                        {!readOnly && onPatchNode && (
                          <button
                            type="button"
                            aria-label="Delete marker"
                            onClick={() =>
                              onPatchNode?.(imgNode.id, {
                                markers: markers.filter((x) => x.id !== m.id),
                                updatedAt: Date.now(),
                              } as Partial<CanvasNode>)
                            }
                            className="text-[var(--vc-text-muted)] hover:text-[var(--vc-danger)]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                    {!readOnly && onPatchNode && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const txt = newMarkerText.trim();
                          if (!txt) return;
                          onPatchNode?.(imgNode.id, {
                            markers: [...markers, { id: crypto.randomUUID(), xPct: 0.5, yPct: 0.5, text: txt }],
                            updatedAt: Date.now(),
                          } as Partial<CanvasNode>);
                          setNewMarkerText("");
                        }}
                        className="flex gap-2"
                      >
                        <input
                          type="text"
                          value={newMarkerText}
                          onChange={(e) => setNewMarkerText(e.target.value)}
                          placeholder="Add photo note marker…"
                          className="flex-1 min-w-0 min-h-[40px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 text-xs"
                        />
                        <button
                          type="submit"
                          className="min-h-[40px] px-3 rounded-[var(--vc-radius-md)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xs font-semibold"
                        >
                          Add
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* 8. PDF */}
            {editingNode.type === "pdf" && (() => {
              const pdf = editingNode as PdfNodeData;
              return (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3 text-xs">
                    <span className="font-semibold truncate">{pdf.fileName || "Document.pdf"}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={readOnly || !onPatchNode || pdf.currentPage <= 1}
                        onClick={() =>
                          onPatchNode?.(pdf.id, {
                            currentPage: Math.max(1, pdf.currentPage - 1),
                            updatedAt: Date.now(),
                          } as Partial<CanvasNode>)
                        }
                        className="min-w-[30px] min-h-[30px] rounded bg-[var(--vc-surface)] font-bold disabled:opacity-40"
                      >
                        −
                      </button>
                      <span className="font-mono px-1">{pdf.currentPage}/{pdf.pageCount}</span>
                      <button
                        type="button"
                        disabled={readOnly || !onPatchNode || pdf.currentPage >= pdf.pageCount}
                        onClick={() =>
                          onPatchNode?.(pdf.id, {
                            currentPage: Math.min(pdf.pageCount, pdf.currentPage + 1),
                            updatedAt: Date.now(),
                          } as Partial<CanvasNode>)
                        }
                        className="min-w-[30px] min-h-[30px] rounded bg-[var(--vc-surface)] font-bold disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={5}
                    readOnly={readOnly || !onPatchNode}
                    value={pdf.extractedText ?? ""}
                    placeholder="Extracted PDF notes…"
                    onChange={(e) =>
                      onPatchNode?.(pdf.id, {
                        extractedText: e.target.value,
                        updatedAt: Date.now(),
                      } as Partial<CanvasNode>)
                    }
                    className="w-full rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3 text-xs"
                  />
                </div>
              );
            })()}

            {/* 9. VIDEO */}
            {editingNode.type === "video" && (() => {
              const vid = editingNode as VideoNodeData;
              return (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <Film className="w-4 h-4 text-[var(--vc-accent)]" />
                    <span className="truncate">{vid.fileName || "Video"}</span>
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-[var(--vc-text-muted)]">
                      Bookmarks ({vid.bookmarks.length})
                    </span>
                    {vid.bookmarks.map((bm: VideoBookmark) => (
                      <div
                        key={bm.id}
                        className="flex items-center gap-2 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 py-2 text-xs"
                      >
                        <span className="font-mono text-[var(--vc-accent)]">
                          {formatDuration(bm.timeSeconds)}
                        </span>
                        <span className="flex-1 truncate">{bm.label}</span>
                        {!readOnly && onPatchNode && (
                          <button
                            type="button"
                            aria-label="Delete bookmark"
                            onClick={() =>
                              onPatchNode?.(vid.id, {
                                bookmarks: vid.bookmarks.filter((x) => x.id !== bm.id),
                                updatedAt: Date.now(),
                              } as Partial<CanvasNode>)
                            }
                            className="text-[var(--vc-text-muted)] hover:text-[var(--vc-danger)]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                    {!readOnly && onPatchNode && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const label = newBookmarkText.trim();
                          if (!label) return;
                          onPatchNode?.(vid.id, {
                            bookmarks: [
                              ...vid.bookmarks,
                              { id: crypto.randomUUID(), timeSeconds: 0, label },
                            ],
                            updatedAt: Date.now(),
                          } as Partial<CanvasNode>);
                          setNewBookmarkText("");
                        }}
                        className="flex gap-2"
                      >
                        <input
                          type="text"
                          value={newBookmarkText}
                          onChange={(e) => setNewBookmarkText(e.target.value)}
                          placeholder="Add bookmark label…"
                          className="flex-1 min-w-0 min-h-[40px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 text-xs"
                        />
                        <button
                          type="submit"
                          className="min-h-[40px] px-3 rounded-[var(--vc-radius-md)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xs font-semibold"
                        >
                          Add
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* 10. FRAME */}
            {editingNode.type === "frame" && (() => {
              const frame = editingNode as FrameNodeData;
              return (
                <div className="space-y-3">
                  {!readOnly && onPatchNode && (
                    <div className="space-y-2">
                      <span className="text-xs font-medium text-[var(--vc-text-muted)]">Accent Color</span>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        {FRAME_SWATCHES.map((swatch) => (
                          <button
                            key={swatch}
                            type="button"
                            aria-label={`Select frame color ${swatch}`}
                            onClick={() =>
                              onPatchNode?.(frame.id, { color: swatch, updatedAt: Date.now() })
                            }
                            className={`h-8 w-8 rounded-full border-2 ${
                              frame.color === swatch ? "border-[var(--vc-text)] scale-110" : "border-transparent"
                            }`}
                            style={{ backgroundColor: swatch }}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                  {!readOnly && onPatchNode && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-[var(--vc-text-muted)]">Aspect</span>
                      {(["16:9", "4:3", "free"] as const).map((ar) => (
                        <button
                          key={ar}
                          type="button"
                          onClick={() =>
                            onPatchNode?.(frame.id, {
                              aspectRatio: ar,
                              updatedAt: Date.now(),
                            } as Partial<CanvasNode>)
                          }
                          className={`min-h-[34px] px-3 rounded-full border text-xs font-semibold ${
                            frame.aspectRatio === ar
                              ? "border-[var(--vc-accent)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
                              : "border-[var(--vc-border)] bg-[var(--vc-surface-elevated)]"
                          }`}
                        >
                          {ar}
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingNodeId(null);
                      handleJumpToFrame(frame);
                    }}
                    className="w-full min-h-[42px] rounded-[var(--vc-radius-md)] border border-[var(--vc-accent)] text-[var(--vc-accent)] text-xs font-semibold"
                  >
                    Zoom to Frame
                  </button>
                </div>
              );
            })()}

            {/* Tags Editor (All types) */}
            {!readOnly && onPatchNode && (
              <div className="space-y-2 border-t border-[var(--vc-border)] pt-3">
                <span className="text-xs font-medium text-[var(--vc-text-muted)]">Tags</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {editingNode.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2.5 py-1 text-[11px]"
                    >
                      <span>#{tag}</span>
                      <button
                        type="button"
                        aria-label={`Remove tag ${tag}`}
                        onClick={() =>
                          onPatchNode?.(editingNode.id, {
                            tags: editingNode.tags.filter((t) => t !== tag),
                            updatedAt: Date.now(),
                          })
                        }
                        className="text-[var(--vc-text-muted)] hover:text-[var(--vc-danger)]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const cleaned = newTagText.trim().replace(/^#+/, "");
                    if (!cleaned || editingNode.tags.includes(cleaned)) return;
                    onPatchNode?.(editingNode.id, {
                      tags: [...editingNode.tags, cleaned],
                      updatedAt: Date.now(),
                    });
                    setNewTagText("");
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={newTagText}
                    onChange={(e) => setNewTagText(e.target.value)}
                    placeholder="Add tag…"
                    className="flex-1 min-w-0 min-h-[38px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 text-xs"
                  />
                  <button
                    type="submit"
                    className="min-h-[38px] px-3 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-xs font-semibold"
                  >
                    Tag
                  </button>
                </form>
              </div>
            )}

            {/* 10. GANTT */}
            {editingNode.type === "gantt" && (() => {
              const gNode = editingNode as GanttNodeData;
              return (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-[var(--vc-text-muted)]">
                    <span>{gNode.tasks.length} tasks</span>
                    <select
                      aria-label="Gantt zoom scale"
                      value={gNode.zoomScale}
                      disabled={readOnly}
                      onChange={(e) =>
                        onPatchNode?.(gNode.id, {
                          zoomScale: e.target.value as GanttNodeData["zoomScale"],
                          updatedAt: Date.now(),
                        } as Partial<CanvasNode>)
                      }
                      className="min-h-[34px] rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2 text-xs text-[var(--vc-text)]"
                    >
                      <option value="day">Day</option>
                      <option value="week">Week</option>
                      <option value="month">Month</option>
                    </select>
                  </div>
                  {gNode.tasks.map((task) => (
                    <div
                      key={task.id}
                      className="rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-2.5 space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={task.title}
                          disabled={readOnly}
                          aria-label="Task title"
                          onChange={(e) =>
                            onPatchNode?.(gNode.id, {
                              tasks: gNode.tasks.map((t) =>
                                t.id === task.id ? { ...t, title: e.target.value } : t,
                              ),
                              updatedAt: Date.now(),
                            } as Partial<CanvasNode>)
                          }
                          className="flex-1 min-w-0 min-h-[34px] rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-2 text-xs font-medium"
                        />
                        {!readOnly && (
                          <button
                            type="button"
                            aria-label={`Send ${task.title} via Arrow`}
                            onClick={() =>
                              openSendViaArrow({
                                nodeId: gNode.id,
                                nodeType: "gantt",
                                kind: "task",
                                label: task.title,
                                rawValue: task,
                                numericValue: task.progress,
                                itemId: task.id,
                              })
                            }
                            className="min-h-[34px] w-[34px] inline-flex items-center justify-center rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] text-[var(--vc-accent)] shrink-0"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                        {!readOnly && (
                          <button
                            type="button"
                            aria-label={`Delete ${task.title}`}
                            onClick={() =>
                              onPatchNode?.(gNode.id, {
                                tasks: gNode.tasks.filter((t) => t.id !== task.id),
                                updatedAt: Date.now(),
                              } as Partial<CanvasNode>)
                            }
                            className="min-h-[34px] w-[34px] inline-flex items-center justify-center rounded-[var(--vc-radius-sm)] text-[var(--vc-danger)] shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          value={task.startDate}
                          disabled={readOnly}
                          aria-label={`${task.title} start date`}
                          onChange={(e) =>
                            onPatchNode?.(gNode.id, {
                              tasks: gNode.tasks.map((t) =>
                                t.id === task.id ? { ...t, startDate: e.target.value } : t,
                              ),
                              updatedAt: Date.now(),
                            } as Partial<CanvasNode>)
                          }
                          className="min-h-[32px] rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-2 text-[11px]"
                        />
                        <input
                          type="date"
                          value={task.endDate}
                          disabled={readOnly}
                          aria-label={`${task.title} end date`}
                          onChange={(e) =>
                            onPatchNode?.(gNode.id, {
                              tasks: gNode.tasks.map((t) =>
                                t.id === task.id ? { ...t, endDate: e.target.value } : t,
                              ),
                              updatedAt: Date.now(),
                            } as Partial<CanvasNode>)
                          }
                          className="min-h-[32px] rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-2 text-[11px]"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={task.progress}
                          disabled={readOnly}
                          aria-label={`${task.title} progress`}
                          onChange={(e) =>
                            onPatchNode?.(gNode.id, {
                              tasks: gNode.tasks.map((t) =>
                                t.id === task.id ? { ...t, progress: Number(e.target.value) } : t,
                              ),
                              updatedAt: Date.now(),
                            } as Partial<CanvasNode>)
                          }
                          className="flex-1 accent-sky-400"
                        />
                        <span className="text-[11px] font-mono w-10 text-right">{task.progress}%</span>
                      </div>
                    </div>
                  ))}
                  {!readOnly && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const title = newGanttTitle.trim();
                        if (!title) return;
                        const today = new Date().toISOString().slice(0, 10);
                        const end = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
                        onPatchNode?.(gNode.id, {
                          tasks: [
                            ...gNode.tasks,
                            {
                              id: `gt-${Date.now().toString(36)}`,
                              title,
                              startDate: today,
                              endDate: end,
                              progress: 0,
                              color: "#38bdf8",
                            },
                          ],
                          updatedAt: Date.now(),
                        } as Partial<CanvasNode>);
                        setNewGanttTitle("");
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={newGanttTitle}
                        onChange={(e) => setNewGanttTitle(e.target.value)}
                        placeholder="Add timeline task…"
                        className="flex-1 min-w-0 min-h-[40px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 text-xs"
                      />
                      <button
                        type="submit"
                        className="min-h-[40px] px-3 rounded-[var(--vc-radius-md)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xs font-semibold"
                      >
                        Add
                      </button>
                    </form>
                  )}
                </div>
              );
            })()}

            {/* 11. TABLE */}
            {editingNode.type === "table" && (() => {
              const tNode = editingNode as TableNodeData;
              return (
                <div className="space-y-3">
                  <div className="overflow-x-auto overscroll-contain rounded-[var(--vc-radius-md)] border border-[var(--vc-border)]">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-[var(--vc-surface-elevated)]">
                          {tNode.columns.map((col) => (
                            <th key={col.id} className="px-2 py-1.5 text-left font-semibold text-emerald-400 whitespace-nowrap">
                              {col.name}
                            </th>
                          ))}
                          {!readOnly && <th className="w-8" aria-label="Row actions" />}
                        </tr>
                      </thead>
                      <tbody>
                        {tNode.rows.map((row) => (
                          <tr key={row.id} className="border-t border-[var(--vc-border)]">
                            {tNode.columns.map((col) => {
                              const rawVal = row.cells[col.id];
                              return (
                                <td key={col.id} className="p-1">
                                  {col.kind === "checkbox" ? (
                                    <input
                                      type="checkbox"
                                      checked={Boolean(rawVal)}
                                      disabled={readOnly}
                                      aria-label={col.name}
                                      onChange={(e) =>
                                        onPatchNode?.(tNode.id, {
                                          rows: tNode.rows.map((r) =>
                                            r.id === row.id
                                              ? { ...r, cells: { ...r.cells, [col.id]: e.target.checked } }
                                              : r,
                                          ),
                                          updatedAt: Date.now(),
                                        } as Partial<CanvasNode>)
                                      }
                                      className="accent-emerald-500"
                                    />
                                  ) : (
                                    <input
                                      type={col.kind === "number" || col.kind === "currency" ? "number" : col.kind === "date" ? "date" : "text"}
                                      value={String(rawVal ?? "")}
                                      disabled={readOnly || col.kind === "formula"}
                                      aria-label={col.name}
                                      onChange={(e) => {
                                        const nextVal =
                                          col.kind === "number" || col.kind === "currency"
                                            ? Number(e.target.value)
                                            : e.target.value;
                                        onPatchNode?.(tNode.id, {
                                          rows: tNode.rows.map((r) =>
                                            r.id === row.id
                                              ? { ...r, cells: { ...r.cells, [col.id]: nextVal } }
                                              : r,
                                          ),
                                          updatedAt: Date.now(),
                                        } as Partial<CanvasNode>);
                                      }}
                                      className="w-24 min-h-[32px] rounded border border-[var(--vc-border)] bg-[var(--vc-surface)] px-1.5 text-[11px]"
                                    />
                                  )}
                                </td>
                              );
                            })}
                            {!readOnly && (
                              <td className="p-1">
                                <button
                                  type="button"
                                  aria-label="Delete row"
                                  onClick={() =>
                                    onPatchNode?.(tNode.id, {
                                      rows: tNode.rows.filter((r) => r.id !== row.id),
                                      updatedAt: Date.now(),
                                    } as Partial<CanvasNode>)
                                  }
                                  className="min-h-[30px] w-[30px] inline-flex items-center justify-center text-[var(--vc-danger)]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        const cells: Record<string, string | number | boolean> = {};
                        for (const col of tNode.columns) {
                          cells[col.id] =
                            col.kind === "checkbox" ? false : col.kind === "number" || col.kind === "currency" ? 0 : "";
                        }
                        onPatchNode?.(tNode.id, {
                          rows: [...tNode.rows, { id: `row-${Date.now().toString(36)}`, cells }],
                          updatedAt: Date.now(),
                        } as Partial<CanvasNode>);
                      }}
                      className="w-full min-h-[40px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-xs font-semibold"
                    >
                      + Add Row
                    </button>
                  )}
                </div>
              );
            })()}

            {/* 12. CHART */}
            {editingNode.type === "chart" && (() => {
              const cNode = editingNode as ChartNodeData;
              const chartKinds: ChartKind[] = ["bar", "line", "donut", "progress", "kpi"];
              return (
                <div className="space-y-3">
                  <div className="grid grid-cols-5 gap-1">
                    {chartKinds.map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        disabled={readOnly}
                        onClick={() =>
                          onPatchNode?.(cNode.id, {
                            chartKind: kind,
                            updatedAt: Date.now(),
                          } as Partial<CanvasNode>)
                        }
                        className={`min-h-[34px] rounded-[var(--vc-radius-sm)] text-[10px] font-semibold uppercase border ${
                          cNode.chartKind === kind
                            ? "border-violet-400 bg-violet-500/20 text-violet-400"
                            : "border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text-muted)]"
                        }`}
                      >
                        {kind}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-2">
                    {cNode.series.map((pt) => (
                      <div key={pt.id} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={pt.label}
                          disabled={readOnly}
                          aria-label="Data point label"
                          onChange={(e) =>
                            onPatchNode?.(cNode.id, {
                              series: cNode.series.map((p) =>
                                p.id === pt.id ? { ...p, label: e.target.value } : p,
                              ),
                              updatedAt: Date.now(),
                            } as Partial<CanvasNode>)
                          }
                          className="flex-1 min-w-0 min-h-[34px] rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2 text-xs"
                        />
                        <input
                          type="number"
                          value={pt.value}
                          disabled={readOnly}
                          aria-label={`${pt.label} value`}
                          onChange={(e) =>
                            onPatchNode?.(cNode.id, {
                              series: cNode.series.map((p) =>
                                p.id === pt.id ? { ...p, value: Number(e.target.value) || 0 } : p,
                              ),
                              updatedAt: Date.now(),
                            } as Partial<CanvasNode>)
                          }
                          className="w-20 min-h-[34px] rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2 text-xs font-mono"
                        />
                        {!readOnly && (
                          <button
                            type="button"
                            aria-label={`Delete ${pt.label}`}
                            onClick={() =>
                              onPatchNode?.(cNode.id, {
                                series: cNode.series.filter((p) => p.id !== pt.id),
                                updatedAt: Date.now(),
                              } as Partial<CanvasNode>)
                            }
                            className="min-h-[34px] w-[34px] inline-flex items-center justify-center text-[var(--vc-danger)]"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  {!readOnly && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const label = newChartLabel.trim();
                        if (!label) return;
                        const val = Number(newChartValue) || 0;
                        onPatchNode?.(cNode.id, {
                          series: [
                            ...cNode.series,
                            { id: `pt-${Date.now().toString(36)}`, label, value: val, color: "#8b5cf6" },
                          ],
                          updatedAt: Date.now(),
                        } as Partial<CanvasNode>);
                        setNewChartLabel("");
                        setNewChartValue("");
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={newChartLabel}
                        onChange={(e) => setNewChartLabel(e.target.value)}
                        placeholder="Label"
                        className="flex-1 min-w-0 min-h-[38px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2.5 text-xs"
                      />
                      <input
                        type="number"
                        value={newChartValue}
                        onChange={(e) => setNewChartValue(e.target.value)}
                        placeholder="Value"
                        className="w-20 min-h-[38px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2 text-xs font-mono"
                      />
                      <button
                        type="submit"
                        className="min-h-[38px] px-3 rounded-[var(--vc-radius-md)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xs font-semibold"
                      >
                        Add
                      </button>
                    </form>
                  )}
                </div>
              );
            })()}

            {/* 13. MIND-MAP */}
            {editingNode.type === "mindmap" && (() => {
              const mNode = editingNode as MindMapNodeData;
              const rootBranch = mNode.branches.find((b) => b.parentId === null) ?? mNode.branches[0];
              return (
                <div className="space-y-3">
                  <div className="space-y-2">
                    {mNode.branches.map((branch) => (
                      <div key={branch.id} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={branch.text}
                          disabled={readOnly}
                          aria-label="Branch text"
                          onChange={(e) =>
                            onPatchNode?.(mNode.id, {
                              branches: mNode.branches.map((b) =>
                                b.id === branch.id ? { ...b, text: e.target.value } : b,
                              ),
                              updatedAt: Date.now(),
                            } as Partial<CanvasNode>)
                          }
                          className="flex-1 min-w-0 min-h-[36px] rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2.5 text-xs"
                        />
                        {!readOnly && (
                          <button
                            type="button"
                            aria-label={`Send branch ${branch.text} via Arrow`}
                            onClick={() =>
                              openSendViaArrow({
                                nodeId: mNode.id,
                                nodeType: "mindmap",
                                kind: "branch",
                                label: branch.text,
                                rawValue: branch,
                                itemId: branch.id,
                              })
                            }
                            className="min-h-[36px] w-[36px] inline-flex items-center justify-center rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] text-[var(--vc-accent)] shrink-0"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                        {!readOnly && branch.parentId !== null && (
                          <button
                            type="button"
                            aria-label={`Delete branch ${branch.text}`}
                            onClick={() =>
                              onPatchNode?.(mNode.id, {
                                branches: mNode.branches.filter((b) => b.id !== branch.id && b.parentId !== branch.id),
                                updatedAt: Date.now(),
                              } as Partial<CanvasNode>)
                            }
                            className="min-h-[36px] w-[36px] inline-flex items-center justify-center text-[var(--vc-danger)] shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  {!readOnly && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const text = newBranchText.trim();
                        if (!text) return;
                        onPatchNode?.(mNode.id, {
                          branches: [
                            ...mNode.branches,
                            {
                              id: `br-${Date.now().toString(36)}`,
                              parentId: rootBranch?.id ?? null,
                              text,
                              color: "#ec4899",
                            },
                          ],
                          updatedAt: Date.now(),
                        } as Partial<CanvasNode>);
                        setNewBranchText("");
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={newBranchText}
                        onChange={(e) => setNewBranchText(e.target.value)}
                        placeholder="Add branch…"
                        className="flex-1 min-w-0 min-h-[40px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 text-xs"
                      />
                      <button
                        type="submit"
                        className="min-h-[40px] px-3 rounded-[var(--vc-radius-md)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] text-xs font-semibold"
                      >
                        Add
                      </button>
                    </form>
                  )}
                </div>
              );
            })()}

            {/* 14. DECISION */}
            {editingNode.type === "decision" && (() => {
              const dNode = editingNode as DecisionNodeData;
              const statuses: DecisionStatus[] = ["draft", "review", "approved", "rejected"];
              return (
                <div className="space-y-3">
                  <div className="grid grid-cols-4 gap-1">
                    {statuses.map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={readOnly}
                        onClick={() =>
                          onPatchNode?.(dNode.id, {
                            status: st,
                            updatedAt: Date.now(),
                          } as Partial<CanvasNode>)
                        }
                        className={`min-h-[34px] rounded-[var(--vc-radius-sm)] text-[10px] font-semibold uppercase border ${
                          dNode.status === st
                            ? "border-amber-400 bg-amber-500/20 text-amber-400"
                            : "border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-[var(--vc-text-muted)]"
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    value={dNode.summary}
                    disabled={readOnly}
                    aria-label="Decision summary"
                    placeholder="Proposal summary…"
                    onChange={(e) =>
                      onPatchNode?.(dNode.id, {
                        summary: e.target.value,
                        updatedAt: Date.now(),
                      } as Partial<CanvasNode>)
                    }
                    className="w-full rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-3 py-2 text-xs"
                  />
                  <div className="space-y-2">
                    {dNode.options.map((opt) => {
                      const chosen = opt.id === dNode.chosenOptionId;
                      return (
                        <div key={opt.id} className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={readOnly}
                            aria-label={`Choose ${opt.title}`}
                            onClick={() =>
                              onPatchNode?.(dNode.id, {
                                chosenOptionId: opt.id,
                                updatedAt: Date.now(),
                              } as Partial<CanvasNode>)
                            }
                            className={`min-h-[34px] w-[34px] inline-flex items-center justify-center rounded-full border shrink-0 ${
                              chosen
                                ? "border-emerald-500 bg-emerald-500/20 text-emerald-500"
                                : "border-[var(--vc-border)] text-[var(--vc-text-muted)]"
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <input
                            type="text"
                            value={opt.title}
                            disabled={readOnly}
                            aria-label="Option title"
                            onChange={(e) =>
                              onPatchNode?.(dNode.id, {
                                options: dNode.options.map((o) =>
                                  o.id === opt.id ? { ...o, title: e.target.value } : o,
                                ),
                                updatedAt: Date.now(),
                              } as Partial<CanvasNode>)
                            }
                            className="flex-1 min-w-0 min-h-[34px] rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2 text-xs"
                          />
                          {!readOnly && (
                            <button
                              type="button"
                              aria-label={`Send option ${opt.title} via Arrow`}
                              onClick={() =>
                                openSendViaArrow({
                                  nodeId: dNode.id,
                                  nodeType: "decision",
                                  kind: "option",
                                  label: opt.title,
                                  rawValue: opt,
                                  numericValue: opt.score,
                                  itemId: opt.id,
                                })
                              }
                              className="min-h-[34px] w-[34px] inline-flex items-center justify-center rounded-[var(--vc-radius-sm)] border border-[var(--vc-border)] text-[var(--vc-accent)] shrink-0"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {!readOnly && (
                    <div className="flex gap-2">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const title = newOptionTitle.trim();
                          if (!title) return;
                          onPatchNode?.(dNode.id, {
                            options: [
                              ...dNode.options,
                              { id: `opt-${Date.now().toString(36)}`, title, pros: [], cons: [], score: 7 },
                            ],
                            updatedAt: Date.now(),
                          } as Partial<CanvasNode>);
                          setNewOptionTitle("");
                        }}
                        className="flex-1 flex gap-2"
                      >
                        <input
                          type="text"
                          value={newOptionTitle}
                          onChange={(e) => setNewOptionTitle(e.target.value)}
                          placeholder="Add option…"
                          className="flex-1 min-w-0 min-h-[38px] rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] px-2.5 text-xs"
                        />
                        <button
                          type="submit"
                          className="min-h-[38px] px-3 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-xs font-semibold"
                        >
                          Add
                        </button>
                      </form>
                      <button
                        type="button"
                        onClick={() => {
                          const approvedAt = Date.now();
                          onPatchNode?.(dNode.id, {
                            status: "approved",
                            stamp: {
                              approvedBy: dNode.owner || "Mobile Reviewer",
                              approvedAt,
                              hash: `local-${approvedAt.toString(36)}`,
                            },
                            updatedAt: approvedAt,
                          } as Partial<CanvasNode>);
                          flashToast("Decision approved");
                        }}
                        className="min-h-[38px] px-3 rounded-[var(--vc-radius-md)] bg-emerald-600 text-white text-xs font-semibold shrink-0"
                      >
                        Approve
                      </button>
                    </div>
                  )}
                  {dNode.stamp && (
                    <p className="text-[11px] font-mono text-emerald-500">
                      Signed by {dNode.stamp.approvedBy} · {dNode.stamp.hash.slice(0, 12)}
                    </p>
                  )}
                </div>
              );
            })()}

            {/* Binding Error Diagnostics & Send via Arrow */}
            {getNodeErrors(editingNode.id).length > 0 && (
              <div
                role="alert"
                className="rounded-[var(--vc-radius-md)] border border-rose-500/40 bg-rose-500/10 p-3 space-y-1.5 text-xs"
              >
                <div className="flex items-center gap-1.5 font-semibold text-rose-500">
                  <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                  <span>Arrow Sync Error</span>
                </div>
                {getNodeErrors(editingNode.id).map((err) => (
                  <div key={`${err.edgeId}-${err.bindingId}`} className="space-y-0.5">
                    <p className="text-[var(--vc-text)]">{err.diagnostic.message}</p>
                    <p className="text-[11px] text-[var(--vc-text-muted)]">Tip: {err.diagnostic.tip}</p>
                  </div>
                ))}
              </div>
            )}

            {!readOnly && editingNode.type !== "frame" && (
              <button
                type="button"
                onClick={() => openSendForNode(editingNode)}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-[var(--vc-radius-md)] border border-[var(--vc-accent)] bg-[var(--vc-surface-elevated)] text-[var(--vc-accent)] text-xs font-semibold"
              >
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                <span>Send via Arrow</span>
              </button>
            )}

            {/* Duplicate / Delete Actions */}
            {!readOnly && (onDuplicateNode || onDeleteNode) && (
              <div className="flex items-center gap-2 pt-2 border-t border-[var(--vc-border)]">
                {onDuplicateNode && (
                  <button
                    type="button"
                    onClick={() => {
                      onDuplicateNode(editingNode.id);
                      setEditingNodeId(null);
                      flashToast("Duplicated");
                    }}
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] text-xs font-semibold"
                  >
                    <Copy className="w-4 h-4" />
                    <span>Duplicate</span>
                  </button>
                )}
                {onDeleteNode && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteNode(editingNode.id);
                      setEditingNodeId(null);
                      setSelectedNodeId(null);
                      flashToast("Deleted");
                    }}
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-[var(--vc-radius-md)] border border-[var(--vc-danger)] text-[var(--vc-danger)] text-xs font-semibold"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </MobileBottomSheet>

      {/* Container-Centered Quick-Add Sheet */}
      <MobileBottomSheet
        open={quickAddPos !== null && !voiceModalOpen}
        title="Add to Board"
        subtitle={quickAddPos ? `Position (${quickAddPos.x}, ${quickAddPos.y})` : undefined}
        onClose={() => setQuickAddPos(null)}
      >
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => {
              const p = quickAddPos ?? getContainerCenterWorld();
              onQuickAdd?.("sticky", p.x, p.y);
              setQuickAddPos(null);
            }}
            className="min-h-[82px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-[11px] font-semibold"
          >
            <StickyNote className="w-5 h-5 text-[var(--vc-warning)]" />
            <span>Sticky</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const p = quickAddPos ?? getContainerCenterWorld();
              onQuickAdd?.("checklist", p.x, p.y);
              setQuickAddPos(null);
            }}
            className="min-h-[82px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-[11px] font-semibold"
          >
            <CheckSquare className="w-5 h-5 text-[var(--vc-success)]" />
            <span>Checklist</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const p = quickAddPos ?? getContainerCenterWorld();
              onQuickAdd?.("markdown", p.x, p.y);
              setQuickAddPos(null);
            }}
            className="min-h-[82px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-[11px] font-semibold"
          >
            <FileText className="w-5 h-5 text-[var(--vc-accent)]" />
            <span>Note</span>
          </button>

          <button
            type="button"
            onClick={() => {
              cameraInputRef.current?.click();
            }}
            className="min-h-[82px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-[11px] font-semibold"
          >
            <Camera className="w-5 h-5 text-pink-400" />
            <span>Photo</span>
          </button>

          <button
            type="button"
            onClick={() => setVoiceModalOpen(true)}
            className="min-h-[82px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-[11px] font-semibold"
          >
            <Mic className="w-5 h-5 text-sky-400" />
            <span>Voice</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const p = quickAddPos ?? getContainerCenterWorld();
              if (onAddRichNode) onAddRichNode("kanban", p.x, p.y);
              else onQuickAdd?.("checklist", p.x, p.y);
              setQuickAddPos(null);
            }}
            className="min-h-[82px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-[11px] font-semibold"
          >
            <Kanban className="w-5 h-5 text-violet-400" />
            <span>Kanban</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const p = quickAddPos ?? getContainerCenterWorld();
              if (onAddRichNode) onAddRichNode("calculator", p.x, p.y);
              else onQuickAdd?.("sticky", p.x, p.y);
              setQuickAddPos(null);
            }}
            className="min-h-[82px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-[11px] font-semibold"
          >
            <Sparkles className="w-5 h-5 text-emerald-400" />
            <span>Calc</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const p = quickAddPos ?? getContainerCenterWorld();
              if (onAddRichNode) onAddRichNode("frame", p.x, p.y);
              else onQuickAdd?.("markdown", p.x, p.y);
              setQuickAddPos(null);
            }}
            className="min-h-[82px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-[11px] font-semibold"
          >
            <Frame className="w-5 h-5 text-[var(--vc-accent)]" />
            <span>Frame</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const p = quickAddPos ?? getContainerCenterWorld();
              if (onAddRichNode) onAddRichNode("gantt", p.x, p.y);
              setQuickAddPos(null);
            }}
            className="min-h-[82px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-[11px] font-semibold"
          >
            <CalendarRange className="w-5 h-5 text-sky-400" />
            <span>Gantt</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const p = quickAddPos ?? getContainerCenterWorld();
              if (onAddRichNode) onAddRichNode("table", p.x, p.y);
              setQuickAddPos(null);
            }}
            className="min-h-[82px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-[11px] font-semibold"
          >
            <Table2 className="w-5 h-5 text-emerald-400" />
            <span>Table</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const p = quickAddPos ?? getContainerCenterWorld();
              if (onAddRichNode) onAddRichNode("chart", p.x, p.y);
              setQuickAddPos(null);
            }}
            className="min-h-[82px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-[11px] font-semibold"
          >
            <BarChart3 className="w-5 h-5 text-violet-400" />
            <span>Chart</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const p = quickAddPos ?? getContainerCenterWorld();
              if (onAddRichNode) onAddRichNode("slider", p.x, p.y);
              setQuickAddPos(null);
            }}
            className="min-h-[82px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-[11px] font-semibold"
          >
            <SlidersHorizontal className="w-5 h-5 text-purple-400" />
            <span>Slider</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const p = quickAddPos ?? getContainerCenterWorld();
              if (onAddRichNode) onAddRichNode("mindmap", p.x, p.y);
              setQuickAddPos(null);
            }}
            className="min-h-[82px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-[11px] font-semibold"
          >
            <GitBranch className="w-5 h-5 text-pink-400" />
            <span>Mind-Map</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const p = quickAddPos ?? getContainerCenterWorld();
              if (onAddRichNode) onAddRichNode("decision", p.x, p.y);
              setQuickAddPos(null);
            }}
            className="min-h-[82px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] flex flex-col items-center justify-center gap-1.5 text-[11px] font-semibold"
          >
            <Scale className="w-5 h-5 text-amber-400" />
            <span>Decision</span>
          </button>
        </div>
      </MobileBottomSheet>

      {/* Voice Brain-Dump Sheet */}
      <MobileBottomSheet
        open={voiceModalOpen}
        title="Voice Brain-Dump"
        subtitle={voiceSupported ? "Speak or type directly onto the board" : "Type your brain-dump note"}
        onClose={() => {
          if (voiceRecording) {
            try {
              speechRef.current?.stop();
            } catch {
              // ignore
            }
            setVoiceRecording(false);
          }
          setVoiceModalOpen(false);
        }}
      >
        <div className="space-y-3">
          {voiceSupported && (
            <button
              type="button"
              onClick={toggleVoiceRecording}
              className={`w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-full font-semibold text-sm ${
                voiceRecording
                  ? "bg-[var(--vc-danger)] text-white"
                  : "bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)]"
              }`}
            >
              {voiceRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span>{voiceRecording ? "Stop Listening" : "Start Voice Capture"}</span>
            </button>
          )}
          <textarea
            rows={4}
            value={voiceText}
            onChange={(e) => setVoiceText(e.target.value)}
            placeholder="Your spoken or typed idea appears here…"
            className="w-full rounded-[var(--vc-radius-md)] border border-[var(--vc-border)] bg-[var(--vc-surface-elevated)] p-3 text-sm"
          />
          <button
            type="button"
            disabled={!voiceText.trim()}
            onClick={handleCommitVoiceDump}
            className="w-full min-h-[46px] rounded-[var(--vc-radius-md)] bg-[var(--vc-success)] text-[#052e16] font-semibold text-sm disabled:opacity-45"
          >
            Add to Board
          </button>
        </div>
      </MobileBottomSheet>
    </div>
  );
}
