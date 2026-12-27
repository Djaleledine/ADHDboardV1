import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolClient, type PoolConfig } from "pg";
import * as schema from "./schema.js";

export type DrizzleDb = NodePgDatabase<typeof schema>;

export interface DbPoolOptions {
  max?: number;
  idleTimeoutMillis?: number;
  connectionTimeoutMillis?: number;
  ssl?: PoolConfig["ssl"];
  applicationName?: string;
}

export interface DbClient {
  db: DrizzleDb;
  pool: Pool;
  healthCheck(): Promise<boolean>;
  close(): Promise<void>;
}

/**
 * Creates a pooled PostgreSQL connection wrapped with Drizzle ORM schema typing.
 */
export function createDbPool(databaseUrl: string, options: DbPoolOptions = {}): DbClient {
  if (!databaseUrl || !databaseUrl.trim()) {
    throw new Error("DATABASE_URL is required to initialize @velocanvas/db pool");
  }

  const pool = new Pool({
    connectionString: databaseUrl,
    max: options.max ?? 15,
    idleTimeoutMillis: options.idleTimeoutMillis ?? 30_000,
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? 5_000,
    ssl: options.ssl,
    application_name: options.applicationName ?? "velocanvas",
  });

  const db = drizzle(pool, { schema });

  return {
    db,
    pool,
    async healthCheck(): Promise<boolean> {
      let client: PoolClient | undefined;
      try {
        client = await pool.connect();
        await client.query("SELECT 1");
        return true;
      } catch {
        return false;
      } finally {
        client?.release();
      }
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
}

/**
 * Runs a callback inside a PostgreSQL transaction with automatic commit/rollback.
 */
export async function withTransaction<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Runs a callback inside a transaction guarded by a transaction-scoped
 * advisory lock (`pg_advisory_xact_lock(hashtext($1))`), serializing
 * concurrent operations such as multi-replica Yjs room compaction.
 */
export async function withAdvisoryLock<T>(
  pool: Pool,
  lockKey: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  return withTransaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [lockKey]);
    return fn(client);
  });
}
