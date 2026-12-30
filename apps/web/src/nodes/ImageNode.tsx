"use client";

import React, { useEffect, useState } from "react";
import type { ContentAddressedBlobStore } from "@velocanvas/sync";
import { ArrowUpRight, Image as ImageIcon, Maximize2, MessageSquare, X } from "lucide-react";
import { useTransfer } from "../components/dataflow/TransferContext";

export interface ImageCommentMarker {
  id: string;
  /** Normalized 0–1 coordinates inside the image container. */
  xPct: number;
  yPct: number;
  author: string;
  text: string;
}

export interface ImageNodeDataLike {
  id: string;
  title: string;
  blobHash?: string;
  src?: string;
  srcUrl?: string;
  fileName?: string;
  caption?: string;
  markers?: ImageCommentMarker[];
}

export interface ImageNodeProps {
  node: ImageNodeDataLike;
  /** Optional BlobStore used to resolve `node.blobHash` when `src`/`srcUrl` is empty or `blob:`. */
  blobStore?: ContentAddressedBlobStore;
  /** Optional resolver mapping an authenticated blob hash to a fetchable URL/object URL. */
  resolveBlobUrl?: (blobHash: string) => string | null;
  onPatch?: (id: string, patch: Partial<ImageNodeDataLike>) => void;
  onAddMarker?: (nodeId: string, marker: Omit<ImageCommentMarker, "id">) => void;
  readOnly?: boolean;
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

/**
 * First-class Image Card backed by the authenticated Blob Store (or safe data/blob URL).
 * Preserves aspect ratio, supports editable caption, pinned comment markers, and lightbox zoom.
 */
export function ImageNode({
  node,
  blobStore,
  resolveBlobUrl,
  onPatch,
  onAddMarker,
  readOnly = false,
}: ImageNodeProps) {
  const { openSendViaArrow } = useTransfer();
  const [inspectOpen, setInspectOpen] = useState(false);
  const [showMarkers, setShowMarkers] = useState(true);
  const [placingMarker, setPlacingMarker] = useState(false);
  const [activeMarkerId, setActiveMarkerId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [blobObjectUrl, setBlobObjectUrl] = useState<string | null>(null);

  const inlineSrc = node.src ?? node.srcUrl;
  const needsBlobResolution =
    Boolean(node.blobHash) && (!inlineSrc || inlineSrc.startsWith("blob:"));

  useEffect(() => {
    if (!blobStore || !node.blobHash || !needsBlobResolution) {
      setBlobObjectUrl(null);
      return;
    }
    let cancelled = false;
    let urlToRevoke: string | null = null;
    void blobStore.getObjectUrl(node.blobHash).then((url) => {
      if (!url) return;
      if (cancelled) {
        URL.revokeObjectURL(url);
        return;
      }
      urlToRevoke = url;
      setBlobObjectUrl(url);
    });
    return () => {
      cancelled = true;
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
    };
  }, [blobStore, node.blobHash, needsBlobResolution]);

  const resolvedFromHash =
    node.blobHash && resolveBlobUrl ? resolveBlobUrl(node.blobHash) : null;
  const safeSrc = isSafeImageSrc(blobObjectUrl ?? resolvedFromHash ?? inlineSrc);

  useEffect(() => {
    setLoadError(false);
  }, [safeSrc]);

  const markers = node.markers ?? [];
  const activeMarker = activeMarkerId
    ? markers.find((m) => m.id === activeMarkerId) ?? null
    : null;

  const handleImageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!placingMarker || readOnly || !onAddMarker) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const xPct = Math.max(0.03, Math.min(0.97, (e.clientX - rect.left) / rect.width));
    const yPct = Math.max(0.03, Math.min(0.97, (e.clientY - rect.top) / rect.height));
    setPlacingMarker(false);
    onAddMarker(node.id, {
      xPct,
      yPct,
      author: "You",
      text: "Review this area",
    });
  };

  return (
    <div
      className="flex flex-col h-full overflow-hidden rounded-lg bg-[var(--vc-surface)] text-[var(--vc-text)]"
    >
      <div
        className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-[var(--vc-border)] text-[11px]"
      >
        <span className="truncate font-medium">
          {node.fileName || node.title || "Image"}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {!readOnly && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const rect = e.currentTarget.getBoundingClientRect();
                const caption = node.caption?.trim() || node.title || node.fileName || "Image";
                openSendViaArrow(
                  {
                    nodeId: node.id,
                    nodeType: "image",
                    kind: "text",
                    label: node.title || node.fileName || "Image caption",
                    rawValue: caption,
                  },
                  { x: rect.left, y: rect.bottom + 4 }
                );
              }}
              aria-label="Send image caption via arrow"
              title="Send image caption via arrow"
              className="p-1 rounded hover:bg-sky-500/20 text-[var(--vc-text-muted)] hover:text-sky-400"
            >
              <ArrowUpRight className="w-3 h-3" />
            </button>
          )}
          {markers.length > 0 && (
            <button
              type="button"
              onClick={() => setShowMarkers((prev) => !prev)}
              aria-pressed={showMarkers}
              aria-label={showMarkers ? "Hide comment markers" : "Show comment markers"}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--vc-surface-hover)] text-[10px]"
            >
              <MessageSquare className="w-3 h-3" />
              {markers.length}
            </button>
          )}
          {!readOnly && onAddMarker && (
            <button
              type="button"
              onClick={() => setPlacingMarker((prev) => !prev)}
              aria-pressed={placingMarker}
              aria-label="Pin comment marker on image"
              title="Click image to pin comment"
              className={`px-1.5 py-0.5 rounded text-[10px] ${
                placingMarker
                  ? "bg-sky-500 text-slate-950 font-semibold"
                  : "hover:bg-[var(--vc-surface-hover)]"
              }`}
            >
              + Pin
            </button>
          )}
          {safeSrc && !loadError && (
            <button
              type="button"
              onClick={() => setInspectOpen(true)}
              aria-label="Inspect image fullscreen"
              title="Inspect image"
              className="p-1 rounded hover:bg-[var(--vc-surface-hover)]"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      <div
        onClick={handleImageClick}
        className={`relative flex-1 min-h-0 flex items-center justify-center bg-[var(--vc-surface-elevated)] overflow-hidden ${
          placingMarker ? "cursor-crosshair" : ""
        }`}
      >
        {safeSrc && !loadError ? (
          <img
            src={safeSrc}
            alt={node.caption || node.title || node.fileName || "Board image"}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setLoadError(true)}
            className="max-w-full max-h-full w-auto h-auto object-contain select-none"
          />
        ) : (
          <div className="flex flex-col items-center gap-1.5 text-[var(--vc-text-muted)] p-4 text-center">
            <ImageIcon className="w-7 h-7 opacity-60" aria-hidden="true" />
            <span className="text-[11px]">
              {loadError ? "Image unavailable (Blob Store auth required)" : "No image attached"}
            </span>
          </div>
        )}

        {showMarkers &&
          safeSrc &&
          !loadError &&
          markers.map((marker, idx) => (
            <button
              key={marker.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveMarkerId((prev) => (prev === marker.id ? null : marker.id));
              }}
              aria-label={`Comment ${idx + 1} by ${marker.author}`}
              style={{
                left: `${(marker.xPct * 100).toFixed(1)}%`,
                top: `${(marker.yPct * 100).toFixed(1)}%`,
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold shadow-md border border-white/70 flex items-center justify-center hover:scale-110 transition-transform"
            >
              {idx + 1}
            </button>
          ))}

        {activeMarker && (
          <div
            data-wheel-trap="true"
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-2 left-2 right-2 max-h-24 overflow-y-auto overscroll-contain rounded-md border border-[var(--vc-border-strong)] bg-[var(--vc-surface-popover)] px-2.5 py-1.5 text-[11px] shadow-lg"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--vc-warning)] truncate">{activeMarker.author}</span>
              <button
                type="button"
                onClick={() => setActiveMarkerId(null)}
                aria-label="Close marker preview"
                className="text-[var(--vc-text-muted)] hover:text-[var(--vc-text)]"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <p className="text-[var(--vc-text)] mt-0.5 line-clamp-2">{activeMarker.text}</p>
          </div>
        )}
      </div>

      <div
        className="px-2.5 py-1.5 border-t border-[var(--vc-border)]"
      >
        {readOnly || !onPatch ? (
          <p className="text-[11px] truncate text-[var(--vc-text-muted)]">
            {node.caption || "—"}
          </p>
        ) : (
          <input
            type="text"
            value={node.caption ?? ""}
            aria-label="Image caption"
            onChange={(e) => onPatch(node.id, { caption: e.target.value })}
            placeholder="Add a caption..."
            className="w-full bg-transparent text-[11px] text-[var(--vc-text)] outline-none placeholder:text-[var(--vc-text-muted)]"
          />
        )}
      </div>

      {inspectOpen && safeSrc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect image: ${node.title || "Image"}`}
          className="fixed inset-0 z-[1000] bg-slate-950/90 flex items-center justify-center p-6"
        >
          <button
            type="button"
            onClick={() => setInspectOpen(false)}
            aria-label="Close image backdrop"
            className="fixed inset-0 w-full h-full cursor-default bg-transparent border-0"
          />
          <button
            type="button"
            onClick={() => setInspectOpen(false)}
            aria-label="Close image inspection"
            className="fixed top-4 right-4 z-20 p-2 rounded-full bg-slate-800 text-white hover:bg-slate-700"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={safeSrc}
            alt={node.caption || node.title || "Inspected board image"}
            className="relative z-10 max-w-full max-h-full object-contain rounded-lg shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
