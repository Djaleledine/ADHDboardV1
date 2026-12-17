import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import * as Y from "yjs";

interface VeloCanvasIDBSchema extends DBSchema {
  updates: {
    key: number;
    value: {
      id?: number;
      roomId: string;
      update: Uint8Array;
      timestamp: number;
    };
    indexes: { "by-room": string };
  };
  snapshots: {
    key: string;
    value: {
      roomId: string;
      snapshot: Uint8Array;
      updatedAt: number;
    };
  };
}

const DB_NAME = "velocanvas-crdt-store";
const DB_VERSION = 1;
const COMPACTION_THRESHOLD = 50;

/**
 * Local-first IndexedDB persistence layer for Yjs CRDT documents.
 * Persists every local/remote binary delta immediately and compacts into
 * a single merged snapshot every COMPACTION_THRESHOLD updates.
 */
export class IndexedDBPersistence {
  private dbPromise: Promise<IDBPDatabase<VeloCanvasIDBSchema> | null>;
  private roomId: string;
  private doc: Y.Doc;
  private pendingSinceCompaction = 0;
  private updateHandler: (update: Uint8Array, origin: unknown) => void;
  private destroyed = false;

  constructor(roomId: string, doc: Y.Doc) {
    this.roomId = roomId;
    this.doc = doc;
    if (typeof indexedDB === "undefined") {
      this.dbPromise = Promise.resolve(null);
    } else {
      this.dbPromise = openDB<VeloCanvasIDBSchema>(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains("updates")) {
            const store = db.createObjectStore("updates", {
              keyPath: "id",
              autoIncrement: true,
            });
            store.createIndex("by-room", "roomId");
          }
          if (!db.objectStoreNames.contains("snapshots")) {
            db.createObjectStore("snapshots", { keyPath: "roomId" });
          }
        },
      });
    }

    this.updateHandler = (update: Uint8Array, origin: unknown) => {
      if (origin === "indexeddb" || this.destroyed) return;
      void this.persistUpdate(update);
    };
  }

  public async load(): Promise<void> {
    const db = await this.dbPromise;
    if (!db) return;
    const snapshotRecord = await db.get("snapshots", this.roomId);
    const updateRecords = await db.getAllFromIndex("updates", "by-room", this.roomId);

    this.doc.transact(() => {
      if (snapshotRecord?.snapshot?.byteLength) {
        Y.applyUpdate(this.doc, snapshotRecord.snapshot, "indexeddb");
      }
      for (const rec of updateRecords) {
        if (rec.update?.byteLength) {
          Y.applyUpdate(this.doc, rec.update, "indexeddb");
        }
      }
    }, "indexeddb");

    this.pendingSinceCompaction = updateRecords.length;
    this.doc.on("update", this.updateHandler);

    if (this.pendingSinceCompaction >= COMPACTION_THRESHOLD) {
      await this.compact();
    }
  }

  private async persistUpdate(update: Uint8Array): Promise<void> {
    const db = await this.dbPromise;
    if (!db) return;
    await db.add("updates", {
      roomId: this.roomId,
      update,
      timestamp: Date.now(),
    });
    this.pendingSinceCompaction += 1;
    if (this.pendingSinceCompaction >= COMPACTION_THRESHOLD) {
      await this.compact();
    }
  }

  public async compact(): Promise<void> {
    const db = await this.dbPromise;
    if (!db) return;
    const merged = Y.encodeStateAsUpdate(this.doc);
    const tx = db.transaction(["snapshots", "updates"], "readwrite");
    await tx.objectStore("snapshots").put({
      roomId: this.roomId,
      snapshot: merged,
      updatedAt: Date.now(),
    });

    const index = tx.objectStore("updates").index("by-room");
    let cursor = await index.openCursor(this.roomId);
    while (cursor) {
      await cursor.delete();
      cursor = await cursor.continue();
    }
    await tx.done;
    this.pendingSinceCompaction = 0;
  }

  public async destroy(): Promise<void> {
    this.destroyed = true;
    this.doc.off("update", this.updateHandler);
    const db = await this.dbPromise;
    db?.close();
  }
}
