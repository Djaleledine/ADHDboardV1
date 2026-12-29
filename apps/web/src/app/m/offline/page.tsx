"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Database, WifiOff } from "lucide-react";

const RECENT_ROOMS_KEY = "velocanvas_recent_rooms";
const CRDT_DB_NAME = "velocanvas-crdt-store";
const MAX_CACHED_BOARDS = 12;

interface CachedBoardEntry {
  roomId: string;
  updatedAt?: number;
  source: "recent" | "indexeddb" | "both";
}

interface RecentRoomRaw {
  roomId?: unknown;
  visitedAt?: unknown;
}

function readRecentRoomsFromStorage(): Map<string, number | undefined> {
  const map = new Map<string, number | undefined>();
  try {
    const raw = window.localStorage.getItem(RECENT_ROOMS_KEY);
    if (!raw) return map;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return map;
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const entry = item as RecentRoomRaw;
      if (typeof entry.roomId === "string" && entry.roomId.trim()) {
        const ts =
          typeof entry.visitedAt === "number" && Number.isFinite(entry.visitedAt)
            ? entry.visitedAt
            : undefined;
        map.set(entry.roomId.trim(), ts);
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return map;
}

function readRoomIdsFromCrdtStore(): Promise<Map<string, number | undefined>> {
  return new Promise((resolve) => {
    const found = new Map<string, number | undefined>();
    let req: IDBOpenDBRequest;
    try {
      req = window.indexedDB.open(CRDT_DB_NAME);
    } catch {
      resolve(found);
      return;
    }

    req.onerror = () => resolve(found);
    req.onsuccess = () => {
      const db = req.result;
      try {
        const storeNames = Array.from(db.objectStoreNames);
        const targetStores = storeNames.filter(
          (name) => name === "snapshots" || name === "updates",
        );
        if (targetStores.length === 0) {
          db.close();
          resolve(found);
          return;
        }
        const tx = db.transaction(targetStores, "readonly");
        if (storeNames.includes("snapshots")) {
          const snapReq = tx.objectStore("snapshots").getAll();
          snapReq.onsuccess = () => {
            const rows: unknown = snapReq.result;
            if (Array.isArray(rows)) {
              for (const row of rows) {
                if (!row || typeof row !== "object") continue;
                const rec = row as { roomId?: unknown; updatedAt?: unknown };
                if (typeof rec.roomId === "string" && rec.roomId.trim()) {
                  const ts =
                    typeof rec.updatedAt === "number" && Number.isFinite(rec.updatedAt)
                      ? rec.updatedAt
                      : undefined;
                  found.set(rec.roomId.trim(), ts);
                }
              }
            }
          };
        }
        if (storeNames.includes("updates")) {
          const updatesStore = tx.objectStore("updates");
          if (updatesStore.indexNames.contains("by-room")) {
            const keyReq = updatesStore.index("by-room").getAllKeys();
            keyReq.onsuccess = () => {
              const keys: unknown = keyReq.result;
              if (Array.isArray(keys)) {
                for (const key of keys) {
                  if (typeof key === "string" && key.trim() && !found.has(key.trim())) {
                    found.set(key.trim(), undefined);
                  }
                }
              }
            };
          }
        }
        tx.oncomplete = () => {
          db.close();
          resolve(found);
        };
        tx.onerror = () => {
          db.close();
          resolve(found);
        };
        tx.onabort = () => {
          db.close();
          resolve(found);
        };
      } catch {
        db.close();
        resolve(found);
      }
    };
  });
}

function formatTimestamp(ts: number | undefined): string {
  if (!ts) return "Cached on device";
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  if (diffMin < 1) return "Updated just now";
  if (diffMin < 60) return `Updated ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Updated ${diffHr}h ago`;
  return `Updated ${Math.floor(diffHr / 24)}d ago`;
}

export default function MobileOfflinePage() {
  const [cachedBoards, setCachedBoards] = useState<CachedBoardEntry[]>([]);
  const [idbCount, setIdbCount] = useState<number>(0);

  useEffect(() => {
    let active = true;

    async function discoverCachedBoards() {
      const merged = new Map<string, CachedBoardEntry>();
      const recentMap = readRecentRoomsFromStorage();
      for (const [roomId, visitedAt] of recentMap.entries()) {
        merged.set(roomId, { roomId, updatedAt: visitedAt, source: "recent" });
      }

      let dbNames: string[] = [];
      try {
        const idbWithList = window.indexedDB as IDBFactory & {
          databases?: () => Promise<Array<{ name?: string }>>;
        };
        if (typeof idbWithList.databases === "function") {
          const list = await idbWithList.databases();
          dbNames = list
            .map((entry) => entry.name)
            .filter(
              (name): name is string =>
                typeof name === "string" && name.startsWith("velocanvas-"),
            );
        }
      } catch {
        dbNames = [];
      }

      if (active) {
        setIdbCount(dbNames.length);
      }

      if (dbNames.includes(CRDT_DB_NAME)) {
        const crdtRooms = await readRoomIdsFromCrdtStore();
        for (const [roomId, updatedAt] of crdtRooms.entries()) {
          const existing = merged.get(roomId);
          if (existing) {
            const bestTs =
              existing.updatedAt !== undefined && updatedAt !== undefined
                ? Math.max(existing.updatedAt, updatedAt)
                : existing.updatedAt ?? updatedAt;
            merged.set(roomId, { roomId, updatedAt: bestTs, source: "both" });
          } else {
            merged.set(roomId, { roomId, updatedAt, source: "indexeddb" });
          }
        }
      }

      for (const dbName of dbNames) {
        if (dbName.startsWith("velocanvas-room-")) {
          const extracted = dbName.slice("velocanvas-room-".length).trim();
          if (extracted && !merged.has(extracted)) {
            merged.set(extracted, { roomId: extracted, source: "indexeddb" });
          }
        }
      }

      const sorted = Array.from(merged.values())
        .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
        .slice(0, MAX_CACHED_BOARDS);

      if (active) {
        setCachedBoards(sorted);
      }
    }

    void discoverCachedBoards();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="vc-mobile-shell flex flex-col items-center justify-center p-6 text-center gap-4 bg-[var(--vc-bg)] text-[var(--vc-text)] overflow-y-auto">
      <span className="h-14 w-14 rounded-full border border-[var(--vc-border-strong)] bg-[var(--vc-surface)] inline-flex items-center justify-center text-[var(--vc-warning)] shrink-0">
        <WifiOff className="w-7 h-7" aria-hidden="true" />
      </span>
      <div className="space-y-1.5 max-w-xs">
        <h1 className="text-lg font-bold">You&apos;re offline</h1>
        <p className="text-sm text-[var(--vc-text-muted)]">
          VeloCanvas keeps working locally on your device. Changes queue safely and sync when
          you&apos;re back online.
        </p>
      </div>

      <div className="flex flex-col gap-2 w-full max-w-xs pt-1">
        <Link
          href="/m/room/sandbox-local"
          className="min-h-[48px] rounded-[var(--vc-radius-lg)] bg-[var(--vc-accent)] text-[var(--vc-accent-contrast)] font-semibold text-sm inline-flex items-center justify-center gap-2"
        >
          <span>Open Local Board</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
        <Link
          href="/m/focus"
          className="min-h-[48px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface)] font-medium text-sm inline-flex items-center justify-center"
        >
          Open Focus &amp; Soundscapes
        </Link>
      </div>

      {cachedBoards.length > 0 && (
        <section
          aria-label="Cached offline boards"
          className="w-full max-w-xs pt-2 space-y-2 text-left"
        >
          <div className="flex items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--vc-text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cached Boards</span>
            </span>
            {idbCount > 0 && (
              <span className="font-mono normal-case">{idbCount} local DB</span>
            )}
          </div>
          <div className="space-y-2">
            {cachedBoards.map((board) => (
              <Link
                key={board.roomId}
                href={`/m/room/${encodeURIComponent(board.roomId)}`}
                className="w-full min-h-[52px] rounded-[var(--vc-radius-lg)] border border-[var(--vc-border)] bg-[var(--vc-surface)] px-3.5 py-2.5 flex items-center gap-3 hover:bg-[var(--vc-surface-hover)]"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold truncate">
                    {board.roomId === "sandbox-local" ? "Local Board" : board.roomId}
                  </div>
                  <div className="text-[11px] text-[var(--vc-text-muted)] truncate">
                    {formatTimestamp(board.updatedAt)}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[var(--vc-text-muted)] shrink-0" />
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
