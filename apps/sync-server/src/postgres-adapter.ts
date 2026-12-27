import { performance } from "node:perf_hooks";
import * as Y from "yjs";
import type { StorageAdapter } from "@velocanvas/sync";
import type { SyncMetrics } from "./metrics.js";

export interface PgClientLike {
  query<R = Record<string, unknown>>(
    text: string,
    values?: unknown[]
  ): Promise<{ rows: R[]; rowCount?: number | null }>;
  release(): void;
}

export interface PgPoolLike {
  query<R = Record<string, unknown>>(
    text: string,
    values?: unknown[]
  ): Promise<{ rows: R[]; rowCount?: number | null }>;
  connect(): Promise<PgClientLike>;
  end(): Promise<void>;
}

export interface PostgresStorageOptions {
  compactionThreshold?: number;
  compactionMaxBytes?: number;
  metrics?: SyncMetrics;
}

const DEFAULT_COMPACTION_THRESHOLD = 100;
const DEFAULT_COMPACTION_MAX_BYTES = 2 * 1024 * 1024;

function toUint8Array(value: unknown): Uint8Array | null {
  if (!value) return null;
  if (Buffer.isBuffer(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value instanceof Uint8Array) {
    return value;
  }
  return null;
}

/**
 * PostgreSQL Yjs StorageAdapter with transactional `pg_advisory_xact_lock` compaction.
 * Safe across multiple sync-server replicas: compaction snapshots and deletes strictly
 * rows with `id <= maxCompactedId` captured inside the advisory-locked transaction.
 */
export class PostgresStorageAdapter implements StorageAdapter {
  public readonly selfCompacting = true;
  private readonly pool: PgPoolLike;
  private readonly compactionThreshold: number;
  private readonly compactionMaxBytes: number;
  private readonly metrics?: SyncMetrics;
  private readonly pendingCounts = new Map<string, number>();
  private readonly pendingBytes = new Map<string, number>();

  constructor(pool: PgPoolLike, options: PostgresStorageOptions = {}) {
    this.pool = pool;
    this.compactionThreshold = Math.max(1, options.compactionThreshold ?? DEFAULT_COMPACTION_THRESHOLD);
    this.compactionMaxBytes = Math.max(1024, options.compactionMaxBytes ?? DEFAULT_COMPACTION_MAX_BYTES);
    this.metrics = options.metrics;
  }

  /**
   * Dynamically imports `pg` so M1 disk-only deployments start cleanly without Postgres.
   */
  public static async fromConnectionString(
    databaseUrl: string,
    options: PostgresStorageOptions & { maxPoolSize?: number } = {}
  ): Promise<PostgresStorageAdapter> {
    const pgModuleName = "pg";
    const pgModule = (await import(pgModuleName)) as {
      Pool?: new (config: Record<string, unknown>) => PgPoolLike;
      default?: { Pool: new (config: Record<string, unknown>) => PgPoolLike };
    };
    const PoolCtor = pgModule.Pool ?? pgModule.default?.Pool;
    if (!PoolCtor) {
      throw new Error("Failed to load pg Pool constructor");
    }
    const pool = new PoolCtor({
      connectionString: databaseUrl,
      max: options.maxPoolSize ?? 10,
    });
    return new PostgresStorageAdapter(pool, options);
  }

  public getPool(): PgPoolLike {
    return this.pool;
  }

  public async loadRoom(boardId: string): Promise<Uint8Array | null> {
    const snapRes = await this.pool.query<{ state_bytes: Buffer }>(
      `SELECT state_bytes
       FROM board_snapshots
       WHERE board_id = $1
       ORDER BY created_at DESC, id DESC
       LIMIT 1`,
      [boardId]
    );

    const updatesRes = await this.pool.query<{ id: string | number; update_bytes: Buffer }>(
      `SELECT id, update_bytes
       FROM board_updates
       WHERE board_id = $1
       ORDER BY id ASC`,
      [boardId]
    );

    const chunks: Uint8Array[] = [];
    const snapBytes = toUint8Array(snapRes.rows[0]?.state_bytes);
    if (snapBytes && snapBytes.byteLength > 0) {
      chunks.push(snapBytes);
    }
    for (const row of updatesRes.rows) {
      const bytes = toUint8Array(row.update_bytes);
      if (bytes && bytes.byteLength > 0) {
        chunks.push(bytes);
      }
    }

    if (chunks.length === 0) return null;
    if (chunks.length === 1) return chunks[0]!;
    return Y.mergeUpdates(chunks);
  }

  public async appendUpdate(boardId: string, update: Uint8Array): Promise<void> {
    if (update.byteLength === 0) return;
    await this.pool.query(
      `INSERT INTO board_updates (board_id, update_bytes) VALUES ($1, $2)`,
      [boardId, Buffer.from(update.buffer, update.byteOffset, update.byteLength)]
    );

    const nextCount = (this.pendingCounts.get(boardId) ?? 0) + 1;
    const nextBytes = (this.pendingBytes.get(boardId) ?? 0) + update.byteLength;
    this.pendingCounts.set(boardId, nextCount);
    this.pendingBytes.set(boardId, nextBytes);

    if (nextCount >= this.compactionThreshold || nextBytes >= this.compactionMaxBytes) {
      this.pendingCounts.set(boardId, 0);
      this.pendingBytes.set(boardId, 0);
      void this.compactRoom(boardId).catch((err) => {
        console.error(`[velocanvas-sync] Background compaction failed for board ${boardId}:`, err);
      });
    }
  }

  public async saveRoom(boardId: string, state: Uint8Array): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [boardId]);

      const maxRes = await client.query<{ max_id: string | number | null }>(
        `SELECT MAX(id) AS max_id FROM board_updates WHERE board_id = $1`,
        [boardId]
      );
      const maxId = maxRes.rows[0]?.max_id;

      await client.query(
        `INSERT INTO board_snapshots (board_id, state_bytes, label) VALUES ($1, $2, $3)`,
        [boardId, Buffer.from(state.buffer, state.byteOffset, state.byteLength), "auto"]
      );

      if (maxId !== null && maxId !== undefined) {
        await client.query(
          `DELETE FROM board_updates WHERE board_id = $1 AND id <= $2`,
          [boardId, maxId]
        );
      }

      await client.query("COMMIT");
      this.pendingCounts.delete(boardId);
      this.pendingBytes.delete(boardId);
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Serialized advisory-locked compaction.
   * Only deletes `board_updates` rows with `id <= maxCompactedId` read before snapshotting,
   * preserving any concurrent updates appended after the read boundary.
   */
  public async compactRoom(
    boardId: string,
    threshold = this.compactionThreshold
  ): Promise<{ compacted: boolean; deletedRows: number }> {
    const startedAt = this.metrics ? performance.now() : 0;
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [boardId]);

      const statsRes = await client.query<{
        cnt: string | number;
        total_bytes: string | number | null;
        max_id: string | number | null;
      }>(
        `SELECT COUNT(*) AS cnt,
                COALESCE(SUM(octet_length(update_bytes)), 0) AS total_bytes,
                MAX(id) AS max_id
         FROM board_updates
         WHERE board_id = $1`,
        [boardId]
      );
      const cnt = Number(statsRes.rows[0]?.cnt ?? 0);
      const totalBytes = Number(statsRes.rows[0]?.total_bytes ?? 0);
      const maxCompactedId = statsRes.rows[0]?.max_id;

      if (
        maxCompactedId === null ||
        maxCompactedId === undefined ||
        (cnt < threshold && totalBytes < this.compactionMaxBytes)
      ) {
        await client.query("COMMIT");
        return { compacted: false, deletedRows: 0 };
      }

      const snapRes = await client.query<{ state_bytes: Buffer }>(
        `SELECT state_bytes
         FROM board_snapshots
         WHERE board_id = $1
         ORDER BY created_at DESC, id DESC
         LIMIT 1`,
        [boardId]
      );
      const updatesRes = await client.query<{ id: string | number; update_bytes: Buffer }>(
        `SELECT id, update_bytes
         FROM board_updates
         WHERE board_id = $1 AND id <= $2
         ORDER BY id ASC`,
        [boardId, maxCompactedId]
      );

      const chunks: Uint8Array[] = [];
      const snapBytes = toUint8Array(snapRes.rows[0]?.state_bytes);
      if (snapBytes && snapBytes.byteLength > 0) {
        chunks.push(snapBytes);
      }
      for (const row of updatesRes.rows) {
        const bytes = toUint8Array(row.update_bytes);
        if (bytes && bytes.byteLength > 0) {
          chunks.push(bytes);
        }
      }

      if (chunks.length === 0) {
        await client.query("COMMIT");
        return { compacted: false, deletedRows: 0 };
      }

      const merged = chunks.length === 1 ? chunks[0]! : Y.mergeUpdates(chunks);
      await client.query(
        `INSERT INTO board_snapshots (board_id, state_bytes, label) VALUES ($1, $2, $3)`,
        [boardId, Buffer.from(merged.buffer, merged.byteOffset, merged.byteLength), "compaction"]
      );

      const delRes = await client.query(
        `DELETE FROM board_updates WHERE board_id = $1 AND id <= $2`,
        [boardId, maxCompactedId]
      );

      await client.query("COMMIT");
      return { compacted: true, deletedRows: delRes.rowCount ?? updatesRes.rows.length };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
      if (this.metrics) {
        this.metrics.observeCompactionDuration(performance.now() - startedAt);
      }
    }
  }

  public async saveCheckpoint(
    roomId: string,
    state: Uint8Array,
    label?: string
  ): Promise<{ id: string; createdAt: number }> {
    const safeLabel = (label ?? `Checkpoint ${new Date().toISOString()}`).slice(0, 120);
    const res = await this.pool.query<{ id: string; created_at: Date | string }>(
      `INSERT INTO board_snapshots (board_id, state_bytes, label)
       VALUES ($1, $2, $3)
       RETURNING id, created_at`,
      [roomId, Buffer.from(state.buffer, state.byteOffset, state.byteLength), safeLabel]
    );
    const row = res.rows[0];
    const createdAt = row?.created_at ? new Date(row.created_at).getTime() : Date.now();
    return {
      id: String(row?.id ?? `${createdAt}`),
      createdAt,
    };
  }

  public async listCheckpoints(
    roomId: string
  ): Promise<{ id: string; label: string; createdAt: number; size: number }[]> {
    const res = await this.pool.query<{
      id: string;
      label: string | null;
      created_at: Date | string;
      byte_size: string | number;
    }>(
      `SELECT id, label, created_at, octet_length(state_bytes) AS byte_size
       FROM board_snapshots
       WHERE board_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [roomId]
    );
    return res.rows.map((row) => ({
      id: String(row.id),
      label: row.label ?? "Snapshot",
      createdAt: new Date(row.created_at).getTime(),
      size: Number(row.byte_size ?? 0),
    }));
  }

  public async loadCheckpoint(roomId: string, checkpointId: string): Promise<Uint8Array | null> {
    const res = await this.pool.query<{ state_bytes: Buffer }>(
      `SELECT state_bytes
       FROM board_snapshots
       WHERE board_id = $1 AND id = $2
       LIMIT 1`,
      [roomId, checkpointId]
    );
    return toUint8Array(res.rows[0]?.state_bytes);
  }

  public async healthCheck(): Promise<boolean> {
    try {
      await this.pool.query("SELECT 1");
      return true;
    } catch {
      return false;
    }
  }

  public async close(): Promise<void> {
    await this.pool.end();
  }
}
