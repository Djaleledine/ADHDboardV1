import { openDB, type DBSchema, type IDBPDatabase } from "idb";

export interface CheckpointMeta {
  id: string;
  roomId: string;
  label: string;
  createdAt: number;
  nodeCount: number;
  edgeCount: number;
  strokeCount: number;
  byteLength: number;
}

export interface CheckpointCounts {
  nodes: number;
  edges: number;
  strokes: number;
}

interface CheckpointRecord extends CheckpointMeta {
  snapshot: Uint8Array;
}

interface CheckpointDBSchema extends DBSchema {
  checkpoints: {
    key: string;
    value: CheckpointRecord;
    indexes: { "by-room": string };
  };
}

const CHECKPOINT_DB_NAME = "velocanvas-checkpoints";
const CHECKPOINT_DB_VERSION = 1;
export const MAX_CHECKPOINTS_PER_ROOM = 25;

function toMeta(record: CheckpointRecord): CheckpointMeta {
  return {
    id: record.id,
    roomId: record.roomId,
    label: record.label,
    createdAt: record.createdAt,
    nodeCount: record.nodeCount,
    edgeCount: record.edgeCount,
    strokeCount: record.strokeCount,
    byteLength: record.byteLength,
  };
}

/**
 * IndexedDB binary Yjs snapshot store for exact Time-Travel checkpoints.
 * Never writes to `localStorage` and caps stored checkpoints at 25 per room,
 * evicting the oldest entries automatically. Falls back to an in-memory map in Node.js.
 */
export class IndexedDBCheckpointStore {
  private dbPromise: Promise<IDBPDatabase<CheckpointDBSchema> | null>;
  private memoryFallback = new Map<string, CheckpointRecord>();
  private readonly maxPerRoom: number;

  constructor(maxPerRoom: number = MAX_CHECKPOINTS_PER_ROOM) {
    this.maxPerRoom = Math.max(1, maxPerRoom);
    if (typeof indexedDB === "undefined") {
      this.dbPromise = Promise.resolve(null);
    } else {
      this.dbPromise = openDB<CheckpointDBSchema>(
        CHECKPOINT_DB_NAME,
        CHECKPOINT_DB_VERSION,
        {
          upgrade(db) {
            if (!db.objectStoreNames.contains("checkpoints")) {
              const store = db.createObjectStore("checkpoints", { keyPath: "id" });
              store.createIndex("by-room", "roomId");
            }
          },
        }
      );
    }
  }

  public async list(roomId: string): Promise<CheckpointMeta[]> {
    const db = await this.dbPromise;
    if (!db) {
      const rows: CheckpointMeta[] = [];
      for (const rec of this.memoryFallback.values()) {
        if (rec.roomId === roomId) {
          rows.push(toMeta(rec));
        }
      }
      return rows.sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
    }
    const rows = await db.getAllFromIndex("checkpoints", "by-room", roomId);
    return rows
      .map(toMeta)
      .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
  }

  public async save(
    roomId: string,
    label: string,
    update: Uint8Array,
    counts: CheckpointCounts
  ): Promise<CheckpointMeta> {
    if (!(update instanceof Uint8Array) || update.byteLength === 0) {
      throw new Error("Invalid checkpoint snapshot: empty payload");
    }
    const copy = update.slice();
    const createdAt = Date.now();
    const id = `cp-${createdAt}-${Math.random().toString(36).slice(2, 10)}`;
    const record: CheckpointRecord = {
      id,
      roomId,
      label: label.trim() || "Checkpoint",
      createdAt,
      nodeCount: Math.max(0, Math.floor(counts.nodes)),
      edgeCount: Math.max(0, Math.floor(counts.edges)),
      strokeCount: Math.max(0, Math.floor(counts.strokes)),
      byteLength: copy.byteLength,
      snapshot: copy,
    };

    const db = await this.dbPromise;
    if (!db) {
      this.memoryFallback.set(record.id, record);
      const roomRecords = Array.from(this.memoryFallback.values())
        .filter((r) => r.roomId === roomId)
        .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
      while (roomRecords.length > this.maxPerRoom) {
        const oldest = roomRecords.shift();
        if (oldest) {
          this.memoryFallback.delete(oldest.id);
        }
      }
      return toMeta(record);
    }

    const tx = db.transaction("checkpoints", "readwrite");
    const store = tx.objectStore("checkpoints");
    await store.put(record);
    const existing = await store.index("by-room").getAll(roomId);
    if (existing.length > this.maxPerRoom) {
      existing.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
      const toEvict = existing.length - this.maxPerRoom;
      for (let i = 0; i < toEvict; i += 1) {
        const oldest = existing[i];
        if (oldest) {
          await store.delete(oldest.id);
        }
      }
    }
    await tx.done;
    return toMeta(record);
  }

  public async loadBinary(id: string): Promise<Uint8Array | null> {
    const db = await this.dbPromise;
    if (!db) {
      const rec = this.memoryFallback.get(id);
      return rec ? rec.snapshot.slice() : null;
    }
    const rec = await db.get("checkpoints", id);
    return rec ? rec.snapshot.slice() : null;
  }

  public async remove(id: string): Promise<void> {
    const db = await this.dbPromise;
    if (!db) {
      this.memoryFallback.delete(id);
      return;
    }
    await db.delete("checkpoints", id);
  }
}
