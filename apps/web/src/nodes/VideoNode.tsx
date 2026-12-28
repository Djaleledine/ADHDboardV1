"use client";

import React, { useEffect, useRef, useState } from "react";
import type { ContentAddressedBlobStore, VideoNodeData } from "@velocanvas/sync";
import { BookmarkPlus, Film } from "lucide-react";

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

export function VideoNode({ node, blobStore, onPatch, readOnly = false }: VideoNodeProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(node.srcUrl ?? null);
  const [bookmarkLabel, setBookmarkLabel] = useState("");

  useEffect(() => {
    if (node.srcUrl) {
      setObjectUrl(node.srcUrl);
      return;
    }
    if (!node.blobHash) return;
    let urlToRevoke: string | null = null;
    void blobStore.getObjectUrl(node.blobHash).then((url) => {
      if (url) {
        urlToRevoke = url;
        setObjectUrl(url);
      }
    });
    return () => {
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
    <div className="flex flex-col h-full bg-slate-950 text-slate-200">
      {!objectUrl ? (
        readOnly ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 p-4 text-center text-xs text-slate-400">
            <Film className="w-7 h-7 text-slate-500" />
            <span>No video attached (read-only view)</span>
          </div>
        ) : (
          <label className="flex-1 flex flex-col items-center justify-center gap-2 p-4 cursor-pointer hover:bg-slate-900/60">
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
            <div className="flex items-center gap-1.5 px-2 py-1.5 border-t border-slate-800 bg-slate-900/70">
              <input
                type="text"
                aria-label="Video bookmark label"
                value={bookmarkLabel}
                onChange={(e) => setBookmarkLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addBookmark();
                }}
                placeholder="Bookmark label..."
                className="flex-1 bg-slate-950 border border-slate-800 rounded px-2 py-0.5 text-[11px] outline-none"
              />
              <button
                type="button"
                aria-label="Add video bookmark"
                onClick={addBookmark}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-600 hover:bg-violet-500 text-[11px] font-medium"
              >
                <BookmarkPlus className="w-3 h-3" />
                Pin
              </button>
            </div>
          )}
          <div className="flex-1 overflow-y-auto px-2 py-1 space-y-1">
            {node.bookmarks.map((bm) => (
              <button
                key={bm.id}
                type="button"
                aria-label={`Jump to ${formatTime(bm.timeSeconds)}: ${bm.label}`}
                onClick={() => {
                  if (videoRef.current) videoRef.current.currentTime = bm.timeSeconds;
                }}
                className="w-full flex items-center gap-2 text-left text-[11px] px-2 py-1 rounded bg-slate-900 hover:bg-slate-800"
              >
                <span className="font-mono text-violet-400">{formatTime(bm.timeSeconds)}</span>
                <span className="truncate text-slate-300">{bm.label}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
