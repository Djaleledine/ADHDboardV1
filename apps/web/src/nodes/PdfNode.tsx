"use client";

import React, { useEffect, useRef, useState } from "react";
import type { ContentAddressedBlobStore, PdfNodeData } from "@velocanvas/sync";
import { ChevronLeft, ChevronRight, FileText, Upload } from "lucide-react";

export interface PdfNodeProps {
  node: PdfNodeData;
  blobStore: ContentAddressedBlobStore;
  onPatch: (id: string, patch: Partial<PdfNodeData>) => void;
  readOnly?: boolean;
}

export function PdfNode({ node, blobStore, onPatch, readOnly = false }: PdfNodeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const extractedForHashRef = useRef<string | null>(null);
  const nodeMetaRef = useRef({
    extractedText: node.extractedText,
    pageCount: node.pageCount,
  });
  nodeMetaRef.current = {
    extractedText: node.extractedText,
    pageCount: node.pageCount,
  };
  const [localPage, setLocalPage] = useState<number>(node.currentPage || 1);
  const [localPageCount, setLocalPageCount] = useState<number>(node.pageCount || 1);
  const [status, setStatus] = useState<string>(
    node.blobHash ? "Loading PDF..." : "Drop or upload a PDF"
  );
  const [loading, setLoading] = useState(false);

  const activePage = readOnly ? localPage : node.currentPage || 1;
  const activePageCount = Math.max(1, node.pageCount || localPageCount);

  useEffect(() => {
    setLocalPage(node.currentPage || 1);
  }, [node.currentPage]);

  useEffect(() => {
    if (!node.blobHash) return;
    let cancelled = false;

    async function renderPage() {
      setLoading(true);
      try {
        const record = await blobStore.get(node.blobHash);
        if (!record || cancelled) {
          if (!cancelled) setStatus("Waiting for blob sync...");
          return;
        }
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";

        const doc = await pdfjs.getDocument({ data: record.data.slice(0) }).promise;
        if (cancelled) return;

        setLocalPageCount(doc.numPages);
        const pageNum = Math.max(1, Math.min(doc.numPages, activePage));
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

        // Extract text once per blobHash to prevent re-render/re-fetch loops
        if (
          !readOnly &&
          extractedForHashRef.current !== node.blobHash &&
          (!nodeMetaRef.current.extractedText || nodeMetaRef.current.pageCount !== doc.numPages)
        ) {
          extractedForHashRef.current = node.blobHash;
          const textParts: string[] = [];
          const maxPagesToIndex = Math.min(doc.numPages, 25);
          for (let p = 1; p <= maxPagesToIndex; p += 1) {
            if (cancelled) return;
            const pg = await doc.getPage(p);
            const tc = await pg.getTextContent();
            textParts.push(
              tc.items.map((item) => ("str" in item ? item.str : "")).join(" ")
            );
          }
          if (!cancelled) {
            onPatch(node.id, {
              pageCount: doc.numPages,
              extractedText: textParts.join("\n").slice(0, 20_000),
            });
          }
        }
        if (!cancelled) setStatus("");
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
  }, [node.blobHash, activePage, blobStore, node.id, readOnly, onPatch]);

  const handleFileUpload = async (file: File) => {
    if (readOnly) return;
    const stored = await blobStore.putFile(file);
    extractedForHashRef.current = null;
    onPatch(node.id, {
      blobHash: stored.hash,
      fileName: stored.fileName,
      title: stored.fileName,
      currentPage: 1,
      extractedText: "",
    });
  };

  const changePage = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(activePageCount, nextPage));
    if (readOnly) {
      setLocalPage(clamped);
    } else {
      onPatch(node.id, { currentPage: clamped });
    }
  };

  return (
    <div className="flex flex-col h-full bg-slate-950/80 text-slate-200">
      {!node.blobHash ? (
        readOnly ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 p-4 text-center text-xs text-slate-400">
            <FileText className="w-7 h-7 text-slate-500" />
            <span>No PDF attached (read-only view)</span>
          </div>
        ) : (
          <label className="flex-1 flex flex-col items-center justify-center gap-2 p-4 cursor-pointer hover:bg-slate-900/60 transition-colors">
            <Upload className="w-7 h-7 text-sky-400" />
            <span className="text-xs font-medium text-slate-300">
              Upload local PDF (stored in BlobStore)
            </span>
            <span className="text-[11px] text-slate-500">
              Text is automatically indexed for offline search
            </span>
            <input
              type="file"
              accept="application/pdf"
              aria-label="Upload PDF file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFileUpload(f);
              }}
            />
          </label>
        )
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
                aria-label="Previous PDF page"
                disabled={activePage <= 1}
                onClick={() => changePage(activePage - 1)}
                className="p-0.5 rounded hover:bg-slate-800 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono" aria-live="polite">
                {activePage}/{activePageCount}
              </span>
              <button
                type="button"
                aria-label="Next PDF page"
                disabled={activePage >= activePageCount}
                onClick={() => changePage(activePage + 1)}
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
              <canvas
                ref={canvasRef}
                aria-label={`${node.fileName} page ${activePage}`}
                className="max-w-full h-auto rounded shadow"
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
