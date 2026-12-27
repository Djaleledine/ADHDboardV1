import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import * as Y from "yjs";
import { isV1FlatDoc, migrateV1DocToV2 } from "./crdt-doc.js";
import {
  validateCueRule,
  type CallCueRule,
  type CueRuleStoreAdapter,
} from "./schema.js";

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

interface PrivateCueIDBSchema extends DBSchema {
  private_cues: {
    key: [string, string, string];
    value: {
      roomId: string;
      userId: string;
      ruleId: string;
      rule: CallCueRule;
      updatedAt: number;
    };
    indexes: { "by-room-user": [string, string] };
  };
}

interface OfflineQueueIDBSchema extends DBSchema {
  pending_sync_updates: {
    key: number;
    value: {
      id?: number;
      roomId: string;
      update: Uint8Array;
      timestamp: number;
    };
    indexes: { "by-room": string };
  };
}

const DB_NAME = "velocanvas-crdt-store";
const DB_VERSION = 1;
const COMPACTION_THRESHOLD = 50;

const PRIVATE_CUES_DB_NAME = "velocanvas-private-cues";
const PRIVATE_CUES_DB_VERSION = 1;

const OFFLINE_QUEUE_DB_NAME = "velocanvas-offline-queue";
const OFFLINE_QUEUE_DB_VERSION = 1;

/**
 * Local-first IndexedDB persistence layer for Yjs CRDT documents.
 * Serializes all `persistUpdate` and `compact` operations behind a per-room
 * promise queue so rapid bursts never drop updates mid-compaction.
 * Automatically migrates legacy flat v1 boards to nested CRDT v2 on load.
 */
export class IndexedDBPersistence {
  private static roomQueues = new Map<string, Promise<void>>();

  private dbPromise: Promise<IDBPDatabase<VeloCanvasIDBSchema> | null>;
  private roomId: string;
  private doc: Y.Doc;
  private pendingSinceCompaction = 0;
  private latestPersistedUpdateId = 0;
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
      void this.enqueue(() => this.persistUpdateInternal(update));
    };
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const prev = IndexedDBPersistence.roomQueues.get(this.roomId) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(fn);
    const tail = run.then(
      () => undefined,
      () => undefined
    );
    IndexedDBPersistence.roomQueues.set(this.roomId, tail);
    return run.finally(() => {
      if (IndexedDBPersistence.roomQueues.get(this.roomId) === tail) {
        IndexedDBPersistence.roomQueues.delete(this.roomId);
      }
    });
  }

  public async load(): Promise<void> {
    const db = await this.dbPromise;
    if (!db) return;

    await this.enqueue(async () => {
      const snapshotRecord = await db.get("snapshots", this.roomId);
      const updateRecords = await db.getAllFromIndex("updates", "by-room", this.roomId);

      let maxId = 0;
      const tempDoc = new Y.Doc();
      try {
        if (snapshotRecord?.snapshot?.byteLength) {
          Y.applyUpdate(tempDoc, snapshotRecord.snapshot, "indexeddb");
        }
        for (const rec of updateRecords) {
          if (typeof rec.id === "number" && rec.id > maxId) {
            maxId = rec.id;
          }
          if (rec.update?.byteLength) {
            Y.applyUpdate(tempDoc, rec.update, "indexeddb");
          }
        }

        this.latestPersistedUpdateId = Math.max(this.latestPersistedUpdateId, maxId);

        let needsMigrationCompact = false;
        if (isV1FlatDoc(tempDoc)) {
          const migrated = migrateV1DocToV2(tempDoc);
          try {
            const migratedBytes = Y.encodeStateAsUpdate(migrated);
            this.doc.transact(() => {
              Y.applyUpdate(this.doc, migratedBytes, "indexeddb");
            }, "indexeddb");
            needsMigrationCompact = true;
          } finally {
            migrated.destroy();
          }
        } else {
          const loadedBytes = Y.encodeStateAsUpdate(tempDoc);
          if (loadedBytes.byteLength > 0) {
            this.doc.transact(() => {
              Y.applyUpdate(this.doc, loadedBytes, "indexeddb");
            }, "indexeddb");
          }
        }

        this.pendingSinceCompaction = updateRecords.length;
        this.doc.on("update", this.updateHandler);

        if (needsMigrationCompact || this.pendingSinceCompaction >= COMPACTION_THRESHOLD) {
          await this.compactInternal();
        }
      } finally {
        tempDoc.destroy();
      }
    });
  }

  private async persistUpdateInternal(update: Uint8Array): Promise<void> {
    if (this.destroyed) return;
    const db = await this.dbPromise;
    if (!db) return;
    const key = await db.add("updates", {
      roomId: this.roomId,
      update,
      timestamp: Date.now(),
    });
    if (typeof key === "number" && key > this.latestPersistedUpdateId) {
      this.latestPersistedUpdateId = key;
    }
    this.pendingSinceCompaction += 1;
    if (this.pendingSinceCompaction >= COMPACTION_THRESHOLD) {
      await this.compactInternal();
    }
  }

  public async persistUpdate(update: Uint8Array): Promise<void> {
    await this.enqueue(() => this.persistUpdateInternal(update));
  }

  private async compactInternal(): Promise<void> {
    const db = await this.dbPromise;
    if (!db) return;

    const maxSeenId = this.latestPersistedUpdateId;
    const merged = Y.encodeStateAsUpdate(this.doc);
    const tx = db.transaction(["snapshots", "updates"], "readwrite");
    await tx.objectStore("snapshots").put({
      roomId: this.roomId,
      snapshot: merged,
      updatedAt: Date.now(),
    });

    const index = tx.objectStore("updates").index("by-room");
    let cursor = await index.openCursor(this.roomId);
    let remaining = 0;
    while (cursor) {
      const pk = cursor.primaryKey;
      if (typeof pk === "number" && pk <= maxSeenId) {
        await cursor.delete();
      } else {
        remaining += 1;
      }
      cursor = await cursor.continue();
    }
    await tx.done;
    this.pendingSinceCompaction = remaining;
  }

  public async compact(): Promise<void> {
    await this.enqueue(() => this.compactInternal());
  }

  public async destroy(): Promise<void> {
    this.destroyed = true;
    this.doc.off("update", this.updateHandler);
    // Drain any in-flight room operations before closing the DB handle
    const pending = IndexedDBPersistence.roomQueues.get(this.roomId);
    if (pending) {
      await pending.catch(() => undefined);
    }
    const db = await this.dbPromise;
    db?.close();
  }
}

/**
 * Per-user IndexedDB store for private presenter cue rules so private battlecards
 * never enter the shared Yjs CRDT. Falls back to an in-memory map in Node.js.
 */
export class IndexedDBCuePrivateStore implements CueRuleStoreAdapter {
  private dbPromise: Promise<IDBPDatabase<PrivateCueIDBSchema> | null>;
  private memoryFallback = new Map<string, CallCueRule>();

  constructor() {
    if (typeof indexedDB === "undefined") {
      this.dbPromise = Promise.resolve(null);
    } else {
      this.dbPromise = openDB<PrivateCueIDBSchema>(
        PRIVATE_CUES_DB_NAME,
        PRIVATE_CUES_DB_VERSION,
        {
          upgrade(db) {
            if (!db.objectStoreNames.contains("private_cues")) {
              const store = db.createObjectStore("private_cues", {
                keyPath: ["roomId", "userId", "ruleId"],
              });
              store.createIndex("by-room-user", ["roomId", "userId"]);
            }
          },
        }
      );
    }
  }

  private memKey(roomId: string, userId: string, ruleId: string): string {
    return `${roomId}\0${userId}\0${ruleId}`;
  }

  public async list(roomId: string, userId: string): Promise<CallCueRule[]> {
    const db = await this.dbPromise;
    if (!db) {
      const prefix = `${roomId}\0${userId}\0`;
      const out: CallCueRule[] = [];
      for (const [k, rule] of this.memoryFallback.entries()) {
        if (k.startsWith(prefix)) {
          out.push(rule);
        }
      }
      return out.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
    }
    const rows = await db.getAllFromIndex("private_cues", "by-room-user", [roomId, userId]);
    return rows
      .map((row) => validateCueRule({ ...row.rule, visibility: "private" }))
      .filter((r): r is CallCueRule => r !== null)
      .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  }

  public async upsert(roomId: string, userId: string, rule: CallCueRule): Promise<void> {
    const validated = validateCueRule({ ...rule, visibility: "private" });
    if (!validated) {
      throw new Error("Invalid private cue rule: targetNodeId is required");
    }
    const db = await this.dbPromise;
    if (!db) {
      this.memoryFallback.set(this.memKey(roomId, userId, validated.id), validated);
      return;
    }
    await db.put("private_cues", {
      roomId,
      userId,
      ruleId: validated.id,
      rule: validated,
      updatedAt: Date.now(),
    });
  }

  public async remove(roomId: string, userId: string, ruleId: string): Promise<void> {
    const db = await this.dbPromise;
    if (!db) {
      this.memoryFallback.delete(this.memKey(roomId, userId, ruleId));
      return;
    }
    await db.delete("private_cues", [roomId, userId, ruleId]);
  }

  public async clear(roomId: string, userId: string): Promise<void> {
    const db = await this.dbPromise;
    if (!db) {
      const prefix = `${roomId}\0${userId}\0`;
      for (const k of Array.from(this.memoryFallback.keys())) {
        if (k.startsWith(prefix)) {
          this.memoryFallback.delete(k);
        }
      }
      return;
    }
    const tx = db.transaction("private_cues", "readwrite");
    const index = tx.objectStore("private_cues").index("by-room-user");
    let cursor = await index.openCursor([roomId, userId]);
    while (cursor) {
      await cursor.delete();
      cursor = await cursor.continue();
    }
    await tx.done;
  }
}

/**
 * Durable queue storing binary Yjs updates created while a session is `auth-expired`
 * or offline. Flushes merged deltas only after `applyFn` resolves without error.
 * Falls back to an in-memory map in Node.js environments.
 */
export class OfflineSessionQueue {
  private dbPromise: Promise<IDBPDatabase<OfflineQueueIDBSchema> | null>;
  private memoryFallback = new Map<string, Array<{ id: number; update: Uint8Array }>>();
  private nextMemoryId = 1;

  constructor() {
    if (typeof indexedDB === "undefined") {
      this.dbPromise = Promise.resolve(null);
    } else {
      this.dbPromise = openDB<OfflineQueueIDBSchema>(
        OFFLINE_QUEUE_DB_NAME,
        OFFLINE_QUEUE_DB_VERSION,
        {
          upgrade(db) {
            if (!db.objectStoreNames.contains("pending_sync_updates")) {
              const store = db.createObjectStore("pending_sync_updates", {
                keyPath: "id",
                autoIncrement: true,
              });
              store.createIndex("by-room", "roomId");
            }
          },
        }
      );
    }
  }

  public async enqueue(roomId: string, update: Uint8Array): Promise<void> {
    if (!(update instanceof Uint8Array) || update.byteLength === 0) return;
    const copy = update.slice();
    const db = await this.dbPromise;
    if (!db) {
      const list = this.memoryFallback.get(roomId) ?? [];
      list.push({ id: this.nextMemoryId++, update: copy });
      this.memoryFallback.set(roomId, list);
      return;
    }
    await db.add("pending_sync_updates", {
      roomId,
      update: copy,
      timestamp: Date.now(),
    });
  }

  public async getPending(roomId: string): Promise<Uint8Array[]> {
    const db = await this.dbPromise;
    if (!db) {
      return (this.memoryFallback.get(roomId) ?? []).map((item) => item.update.slice());
    }
    const rows = await db.getAllFromIndex("pending_sync_updates", "by-room", roomId);
    return rows.map((row) => row.update);
  }

  public async count(roomId: string): Promise<number> {
    const db = await this.dbPromise;
    if (!db) {
      return (this.memoryFallback.get(roomId) ?? []).length;
    }
    return db.countFromIndex("pending_sync_updates", "by-room", roomId);
  }

  public async flushAndClear(
    roomId: string,
    applyFn: (merged: Uint8Array) => Promise<void>
  ): Promise<number> {
    const db = await this.dbPromise;
    if (!db) {
      const records = this.memoryFallback.get(roomId) ?? [];
      if (records.length === 0) return 0;
      const maxId = records[records.length - 1]!.id;
      const merged = Y.mergeUpdates(records.map((r) => r.update));
      await applyFn(merged);
      const remaining = (this.memoryFallback.get(roomId) ?? []).filter((r) => r.id > maxId);
      if (remaining.length > 0) {
        this.memoryFallback.set(roomId, remaining);
      } else {
        this.memoryFallback.delete(roomId);
      }
      return records.length;
    }

    const rows = await db.getAllFromIndex("pending_sync_updates", "by-room", roomId);
    if (rows.length === 0) return 0;
    let maxId = 0;
    for (const row of rows) {
      if (typeof row.id === "number" && row.id > maxId) {
        maxId = row.id;
      }
    }
    const merged = Y.mergeUpdates(rows.map((r) => r.update));
    await applyFn(merged);

    const tx = db.transaction("pending_sync_updates", "readwrite");
    const index = tx.objectStore("pending_sync_updates").index("by-room");
    let cursor = await index.openCursor(roomId);
    while (cursor) {
      if (typeof cursor.primaryKey === "number" && cursor.primaryKey <= maxId) {
        await cursor.delete();
      }
      cursor = await cursor.continue();
    }
    await tx.done;
    return rows.length;
  }
}
