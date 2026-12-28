"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, HardDriveDownload, X } from "lucide-react";

interface DetectedLocalBoard {
  dbName: string;
  title: string;
  snapshotBase64: string;
}

export interface SandboxImportBannerProps {
  workspaceId?: string;
  onImported?: () => void;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function scanLocalIndexedDbBoards(): Promise<DetectedLocalBoard[]> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return [];
  const dbsApi = indexedDB as IDBFactory & {
    databases?: () => Promise<Array<{ name?: string }>>;
  };
  if (typeof dbsApi.databases !== "function") return [];

  try {
    const list = await dbsApi.databases();
    const candidates = list
      .map((d) => d.name ?? "")
      .filter((name) => name.startsWith("velocanvas") || name.includes("yjs"));

    const found: DetectedLocalBoard[] = [];
    for (const dbName of candidates.slice(0, 10)) {
      const payload = await readFirstSnapshotFromDb(dbName);
      if (payload) {
        found.push({
          dbName,
          title: dbName.replace(/^velocanvas[-_]?/i, "Local Board ") || "Imported Local Board",
          snapshotBase64: payload,
        });
      }
    }
    return found;
  } catch {
    return [];
  }
}

function readFirstSnapshotFromDb(dbName: string): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const openReq = indexedDB.open(dbName);
      openReq.onerror = () => resolve(null);
      openReq.onsuccess = () => {
        const db = openReq.result;
        const storeName = Array.from(db.objectStoreNames).find(
          (n) => n === "updates" || n === "snapshots" || n === "docs"
        );
        if (!storeName) {
          db.close();
          resolve(null);
          return;
        }
        try {
          const tx = db.transaction(storeName, "readonly");
          const getAll = tx.objectStore(storeName).getAll();
          getAll.onerror = () => {
            db.close();
            resolve(null);
          };
          getAll.onsuccess = () => {
            db.close();
            const records = getAll.result as unknown[];
            const first = records[0];
            if (first instanceof Uint8Array && first.byteLength > 0) {
              resolve(uint8ToBase64(first));
              return;
            }
            if (
              first &&
              typeof first === "object" &&
              "value" in first &&
              (first as { value: unknown }).value instanceof Uint8Array
            ) {
              resolve(uint8ToBase64((first as { value: Uint8Array }).value));
              return;
            }
            resolve(null);
          };
        } catch {
          db.close();
          resolve(null);
        }
      };
    } catch {
      resolve(null);
    }
  });
}

export function SandboxImportBanner({ workspaceId, onImported }: SandboxImportBannerProps) {
  const [detected, setDetected] = useState<DetectedLocalBoard[]>([]);
  const [dismissed, setDismissed] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importedCount, setImportedCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void scanLocalIndexedDbBoards().then((items) => {
      if (active) setDetected(items);
    });
    return () => {
      active = false;
    };
  }, []);

  if (dismissed || (detected.length === 0 && importedCount === null)) {
    return null;
  }

  async function handleImportAll() {
    setError(null);
    setImporting(true);
    let success = 0;
    try {
      for (const board of detected) {
        const res = await fetch("/api/boards/import-local", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: board.title,
            workspaceId,
            snapshotBase64: board.snapshotBase64,
            companyTab: "engineering",
            visibility: "workspace",
          }),
        });
        if (res.ok) success += 1;
      }
      if (success > 0) {
        setImportedCount(success);
        setDetected([]);
        onImported?.();
      } else {
        setError("No compatible Yjs snapshots could be imported.");
      }
    } catch {
      setError("Import failed due to a network error.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div
      role="region"
      aria-label="Local browser boards import"
      className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4"
      style={{
        backgroundColor: "var(--vc-surface-elevated)",
        borderColor: "var(--vc-border-strong)",
        color: "var(--vc-text)",
      }}
    >
      <div className="flex items-start gap-3">
        {importedCount !== null ? (
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" style={{ color: "var(--vc-success)" }} aria-hidden="true" />
        ) : (
          <HardDriveDownload className="mt-0.5 h-5 w-5 shrink-0" style={{ color: "var(--vc-accent)" }} aria-hidden="true" />
        )}
        <div>
          <p className="text-sm font-semibold">
            {importedCount !== null
              ? `Imported ${importedCount} local board${importedCount === 1 ? "" : "s"} into your EU workspace.`
              : `${detected.length} local browser board${detected.length === 1 ? "" : "s"} detected`}
          </p>
          <p className="mt-0.5 text-xs" style={{ color: "var(--vc-text-muted)" }}>
            {error ??
              "Migrate offline IndexedDB canvases securely into Postgres-backed EU rooms."}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {importedCount === null && (
          <button
            type="button"
            disabled={importing}
            onClick={handleImportAll}
            className="min-h-[40px] rounded-lg px-3.5 py-2 text-xs font-semibold transition disabled:opacity-60"
            style={{
              backgroundColor: "var(--vc-accent)",
              color: "var(--vc-accent-contrast)",
            }}
          >
            {importing ? "Importing…" : "Import boards"}
          </button>
        )}
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss local import banner"
          className="rounded-lg p-2 transition hover:opacity-80"
          style={{ color: "var(--vc-text-muted)" }}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
