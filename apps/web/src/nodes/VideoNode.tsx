"use client";

import React, { useEffect, useRef, useState } from "react";
import type { ContentAddressedBlobStore, VideoNodeData } from "@velocanvas/sync";
import { ArrowUpRight, BookmarkPlus, Film } from "lucide-react";
import { useTransfer } from "../components/dataflow/TransferContext";

export interface VideoNodeProps {
  node: VideoNodeData;
  blobStore: ContentAddressedBlobStore;
  onPatch: (id: string, patch: Partial<VideoNodeData>) => void;
  readOnly?: boolean;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function isSafeVideoSrc(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("blob:") || trimmed.startsWith("/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function VideoNode({ node, blobStore, onPatch, readOnly = false }: VideoNodeProps) {
  const { openSendViaArrow } = useTransfer();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const safeExternalUrl = isSafeVideoSrc(node.srcUrl);
  const [objectUrl, setObjectUrl] = useState<string | null>(safeExternalUrl);
  const [bookmarkLabel, setBookmarkLabel] = useState("");

  useEffect(() => {
    const validated = isSafeVideoSrc(node.srcUrl);
    if (node.srcUrl) {
      setObjectUrl(validated);
      return;
    }
    if (!node.blobHash) {
      setObjectUrl(null);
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
      setObjectUrl(url);
    });
    return () => {
      cancelled = true;
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
    };
  }, [node.blobHash, node.srcUrl, blobStore]);

  const handleUpload = async (file: File) => {
    if (readOnly) return;
    const stored = await blobStore.putFile(file);
    onPatch(node.id, {
      blobHash: stored.hash,
      fileName: stored.fileName,
      title: stored.fileName,
    });
  };

  const addBookmark = () => {
    if (readOnly) return;
    const t = videoRef.current?.currentTime ?? 0;
    const label = bookmarkLabel.trim() || `Note at ${formatTime(t)}`;
    onPatch(node.id, {
      bookmarks: [
        ...node.bookmarks,
        { id: crypto.randomUUID(), timeSeconds: t, label },
      ],
    });
    setBookmarkLabel("");
  };

  return (
    <div className="flex flex-col h-full bg-[var(--vc-surface)] text-[var(--vc-text)]">
      {!objectUrl ? (
        readOnly ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 p-4 text-center text-xs text-[var(--vc-text-muted)]">
            <Film className="w-7 h-7 opacity-60" />
            <span>No video attached (read-only view)</span>
          </div>
        ) : (
          <label className="flex-1 flex flex-col items-center justify-center gap-2 p-4 cursor-pointer hover:bg-[var(--vc-surface-hover)]">
            <Film className="w-7 h-7 text-violet-400" />
            <span className="text-xs font-medium">Upload video file (MP4 / WebM)</span>
            <input
              type="file"
              accept="video/mp4,video/webm"
              aria-label="Upload video file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUpload(f);
              }}
            />
          </label>
        )
      ) : (
        <>
          <video
            ref={videoRef}
            src={objectUrl}
            controls
            aria-label={node.fileName || "Embedded video"}
            className="w-full max-h-[62%] bg-black"
          >
            <track kind="captions" />
          </video>
          {!readOnly && (
            <div className="flex items-center gap-1.5 px-2 py-1.5 border-t border-[var(--vc-border)] bg-[var(--vc-surface-elevated)]">
              <input
                type="text"
                aria-label="Video bookmark label"
                value={bookmarkLabel}
                onChange={(e) => setBookmarkLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addBookmark();
                }}
                placeholder="Bookmark label..."
                className="flex-1 bg-[var(--vc-surface)] border border-[var(--vc-border)] rounded px-2 py-0.5 text-[11px] text-[var(--vc-text)] placeholder:text-[var(--vc-text-muted)] outline-none"
              />
              <button
                type="button"
                aria-label="Add video bookmark"
                onClick={addBookmark}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-medium"
              >
                <BookmarkPlus className="w-3 h-3" />
                Pin
              </button>
            </div>
          )}
          <div
            data-wheel-trap="true"
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 py-1 space-y-1"
          >
            {node.bookmarks.map((bm) => (
              <div
                key={bm.id}
                className="group/bm flex items-center gap-1 rounded bg-[var(--vc-surface-elevated)] hover:bg-[var(--vc-surface-hover)] pr-1"
              >
                <button
                  type="button"
                  aria-label={`Jump to ${formatTime(bm.timeSeconds)}: ${bm.label}`}
                  onClick={() => {
                    if (videoRef.current) videoRef.current.currentTime = bm.timeSeconds;
                  }}
                  className="flex-1 min-w-0 flex items-center gap-2 text-left text-[11px] px-2 py-1"
                >
                  <span className="font-mono text-violet-400 shrink-0">{formatTime(bm.timeSeconds)}</span>
                  <span className="truncate text-[var(--vc-text)]">{bm.label}</span>
                </button>
                {!readOnly && (
                  <button
                    type="button"
                    aria-label={`Send bookmark ${bm.label} via arrow`}
                    title="Send bookmark via arrow"
                    onClick={(e) => {
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      openSendViaArrow(
                        {
                          nodeId: node.id,
                          nodeType: "video",
                          kind: "text",
                          label: bm.label,
                          rawValue: `${formatTime(bm.timeSeconds)} — ${bm.label}`,
                          itemId: bm.id,
                        },
                        { x: rect.left, y: rect.bottom + 4 }
                      );
                    }}
                    className="p-0.5 rounded opacity-0 group-hover/bm:opacity-100 focus:opacity-100 hover:bg-sky-500/20 text-[var(--vc-text-muted)] hover:text-sky-400 transition-opacity shrink-0"
                  >
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
