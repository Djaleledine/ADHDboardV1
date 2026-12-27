import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import * as Y from "yjs";
import type { StorageAdapter } from "@velocanvas/sync";

interface CheckpointMeta {
  id: string;
  label: string;
  createdAt: number;
  size: number;
}

/**
 * SHA-256 hex hashed, atomic file-backed room persistence implementing StorageAdapter.
 * - Eliminates path collisions (`team/a` vs `team_a`) and traversal via SHA-256 keys.
 * - Uses unique `<target>.tmp.<uuid>` atomic rename with error cleanup.
 * - Serializes concurrent writes per room via an in-memory promise queue.
 */
export class RoomPersistence implements StorageAdapter {
  private readonly roomsDir: string;
  private readonly checkpointsDir: string;
  private readonly writeQueues = new Map<string, Promise<void>>();

  constructor(dataDir: string) {
    this.roomsDir = path.join(dataDir, "rooms");
    this.checkpointsDir = path.join(dataDir, "checkpoints");
  }

  public async init(): Promise<void> {
    await fs.mkdir(this.roomsDir, { recursive: true });
    await fs.mkdir(this.checkpointsDir, { recursive: true });
  }

  public static hashRoomId(roomId: string): string {
    return crypto.createHash("sha256").update(roomId, "utf8").digest("hex");
  }

  private roomFile(roomId: string): string {
    return path.join(this.roomsDir, `${RoomPersistence.hashRoomId(roomId)}.yjs`);
  }

  private roomWalFile(roomId: string): string {
    return path.join(this.roomsDir, `${RoomPersistence.hashRoomId(roomId)}.wal`);
  }

  private enqueueWrite<T>(roomId: string, op: () => Promise<T>): Promise<T> {
    const prev = this.writeQueues.get(roomId) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(op);
    const tail = run.then(
      () => undefined,
      () => undefined
    );
    this.writeQueues.set(roomId, tail);
    void tail.finally(() => {
      if (this.writeQueues.get(roomId) === tail) {
        this.writeQueues.delete(roomId);
      }
    });
    return run;
  }

  private async atomicWrite(target: string, data: Uint8Array | string): Promise<void> {
    const tmp = `${target}.tmp.${crypto.randomUUID()}`;
    try {
      await fs.writeFile(tmp, data);
      await fs.rename(tmp, target);
    } catch (err) {
      await fs.unlink(tmp).catch(() => undefined);
      throw err;
    }
  }

  private parseWalFrames(walBuf: Buffer): Uint8Array[] {
    const updates: Uint8Array[] = [];
    let offset = 0;
    while (offset + 4 <= walBuf.byteLength) {
      const len = walBuf.readUInt32BE(offset);
      offset += 4;
      if (len === 0 || offset + len > walBuf.byteLength) {
        // Ignore incomplete trailing record written during an abrupt crash
        break;
      }
      updates.push(new Uint8Array(walBuf.buffer, walBuf.byteOffset + offset, len));
      offset += len;
    }
    return updates;
  }

  public async loadRoom(roomId: string): Promise<Uint8Array | null> {
    const parts: Uint8Array[] = [];

    try {
      const snap = await fs.readFile(this.roomFile(roomId));
      if (snap.byteLength > 0) {
        parts.push(new Uint8Array(snap.buffer, snap.byteOffset, snap.byteLength));
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw err;
      }
    }

    try {
      const wal = await fs.readFile(this.roomWalFile(roomId));
      parts.push(...this.parseWalFrames(wal));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw err;
      }
    }

    if (parts.length === 0) return null;
    if (parts.length === 1) return parts[0]!;
    return Y.mergeUpdates(parts);
  }

  public async saveRoom(roomId: string, state: Uint8Array): Promise<void> {
    await this.enqueueWrite(roomId, async () => {
      await this.atomicWrite(this.roomFile(roomId), state);
      await fs.unlink(this.roomWalFile(roomId)).catch((err: NodeJS.ErrnoException) => {
        if (err.code !== "ENOENT") throw err;
      });
    });
  }

  public async appendUpdate(roomId: string, update: Uint8Array): Promise<void> {
    if (update.byteLength === 0) return;
    await this.enqueueWrite(roomId, async () => {
      const frame = Buffer.allocUnsafe(4 + update.byteLength);
      frame.writeUInt32BE(update.byteLength, 0);
      frame.set(update, 4);
      await fs.appendFile(this.roomWalFile(roomId), frame);
    });
  }

  public async saveCheckpoint(
    roomId: string,
    state: Uint8Array,
    label?: string
  ): Promise<{ id: string; createdAt: number }> {
    const roomHash = RoomPersistence.hashRoomId(roomId);
    const createdAt = Date.now();
    const id = `${createdAt}-${crypto.randomUUID().slice(0, 8)}`;
    const safeLabel = (label ?? `Checkpoint ${new Date(createdAt).toISOString()}`).slice(0, 120);
    const meta: CheckpointMeta = {
      id,
      label: safeLabel,
      createdAt,
      size: state.byteLength,
    };

    const binTarget = path.join(this.checkpointsDir, `${roomHash}_${id}.yjs`);
    const metaTarget = path.join(this.checkpointsDir, `${roomHash}_${id}.json`);
    await this.enqueueWrite(roomId, async () => {
      await this.atomicWrite(binTarget, state);
      await this.atomicWrite(metaTarget, JSON.stringify(meta));
    });

    return { id, createdAt };
  }

  public async listCheckpoints(
    roomId: string
  ): Promise<{ id: string; label: string; createdAt: number; size: number }[]> {
    const prefix = `${RoomPersistence.hashRoomId(roomId)}_`;
    let entries: string[];
    try {
      entries = await fs.readdir(this.checkpointsDir);
    } catch {
      return [];
    }

    const metas: CheckpointMeta[] = [];
    for (const file of entries) {
      if (!file.startsWith(prefix) || !file.endsWith(".json")) continue;
      try {
        const raw = await fs.readFile(path.join(this.checkpointsDir, file), "utf8");
        const parsed = JSON.parse(raw) as CheckpointMeta;
        if (
          typeof parsed.id === "string" &&
          typeof parsed.label === "string" &&
          typeof parsed.createdAt === "number" &&
          typeof parsed.size === "number"
        ) {
          metas.push(parsed);
        }
      } catch {
        // Ignore corrupted metadata entries
      }
    }

    metas.sort((a, b) => b.createdAt - a.createdAt);
    return metas;
  }

  public async loadCheckpoint(roomId: string, checkpointId: string): Promise<Uint8Array | null> {
    if (!/^[a-zA-Z0-9-]+$/.test(checkpointId)) {
      return null;
    }
    const target = path.join(this.checkpointsDir, `${RoomPersistence.hashRoomId(roomId)}_${checkpointId}.yjs`);
    try {
      const buf = await fs.readFile(target);
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw err;
    }
  }

  public async healthCheck(): Promise<boolean> {
    try {
      const probe = path.join(this.roomsDir, `.health.${crypto.randomUUID()}`);
      await fs.writeFile(probe, "ok");
      await fs.unlink(probe);
      return true;
    } catch {
      return false;
    }
  }
}
