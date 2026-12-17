"use client";

import React, { useEffect, useRef, useState } from "react";
import type { ContentAddressedBlobStore, PdfNodeData } from "@velocanvas/sync";
import { ChevronLeft, ChevronRight, FileText, Upload } from "lucide-react";

interface PdfNodeProps {
  node: PdfNodeData;
  blobStore: ContentAddressedBlobStore;
  onPatch: (id: string, patch: Partial<PdfNodeData>) => void;
}

export function PdfNode({ node, blobStore, onPatch }: PdfNodeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<string>(node.blobHash ? "Loading PDF..." : "Drop or upload a PDF");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!node.blobHash) return;
    let cancelled = false;

    async function renderPage() {
      setLoading(true);
      try {
        const record = await blobStore.get(node.blobHash);
        if (!record || cancelled) {
          setStatus("Waiting for blob sync...");
          return;
        }
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.mjs`;

        const doc = await pdfjs.getDocument({ data: record.data.slice(0) }).promise;
        if (cancelled) return;

        const pageNum = Math.max(1, Math.min(doc.numPages, node.currentPage || 1));
        const page = await doc.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1.25 });

        const canvas = canvasRef.current;
        if (canvas) {
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            await page.render({ canvasContext: ctx, viewport }).promise;
          }
        }

        // Extract text once for offline semantic search if not yet indexed
        if (!node.extractedText || node.pageCount !== doc.numPages) {
          const textParts: string[] = [];
          const maxPagesToIndex = Math.min(doc.numPages, 25);
          for (let p = 1; p <= maxPagesToIndex; p++) {
            const pg = await doc.getPage(p);
            const tc = await pg.getTextContent();
            textParts.push(
              tc.items
                .map((item) => ("str" in item ? item.str : ""))
                .join(" ")
            );
          }
          onPatch(node.id, {
            pageCount: doc.numPages,
            extractedText: textParts.join("\n").slice(0, 20_000),
          });
        }
        setStatus("");
      } catch (err) {
        if (!cancelled) {
          setStatus(`PDF render error: ${(err as Error).message}`);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void renderPage();
    return () => {
      cancelled = true;
    };
  }, [node.blobHash, node.currentPage, blobStore, node.id, node.extractedText, node.pageCount, onPatch]);

  const handleFileUpload = async (file: File) => {
    const stored = await blobStore.putFile(file);
    onPatch(node.id, {
      blobHash: stored.hash,
      fileName: stored.fileName,
      title: stored.fileName,
      currentPage: 1,
      extractedText: "",
    });
  };

  return (
    <div className="flex flex-col h-full bg-slate-950/80 text-slate-200">
      {!node.blobHash ? (
        <label className="flex-1 flex flex-col items-center justify-center gap-2 p-4 cursor-pointer hover:bg-slate-900/60 transition-colors">
          <Upload className="w-7 h-7 text-sky-400" />
          <span className="text-xs font-medium text-slate-300">Upload local PDF (stored in BlobStore)</span>
          <span className="text-[11px] text-slate-500">Text is automatically indexed for offline search</span>
          <input
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFileUpload(f);
            }}
          />
        </label>
      ) : (
        <>
          <div className="flex items-center justify-between px-2.5 py-1 border-b border-slate-800 bg-slate-900/70 text-[11px]">
            <span className="inline-flex items-center gap-1 truncate max-w-[160px]">
              <FileText className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              {node.fileName}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={node.currentPage <= 1}
                onClick={() => onPatch(node.id, { currentPage: Math.max(1, node.currentPage - 1) })}
                className="p-0.5 rounded hover:bg-slate-800 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono">
                {node.currentPage}/{Math.max(1, node.pageCount)}
              </span>
              <button
                type="button"
                disabled={node.currentPage >= node.pageCount}
                onClick={() =>
                  onPatch(node.id, { currentPage: Math.min(node.pageCount || 1, node.currentPage + 1) })
                }
                className="p-0.5 rounded hover:bg-slate-800 disabled:opacity-40"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-auto flex items-center justify-center p-2 bg-slate-900/40">
            {status ? (
              <p className="text-xs text-slate-400">{loading ? "Rendering PDF..." : status}</p>
            ) : (
              <canvas ref={canvasRef} className="max-w-full h-auto rounded shadow" />
            )}
          </div>
        </>
      )}
    </div>
  );
}
