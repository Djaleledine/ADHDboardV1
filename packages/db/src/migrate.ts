import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Pool, PoolClient } from "pg";

export const MIGRATION_ADVISORY_LOCK_ID = 88421001;

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

function sha256Hex(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

function defaultMigrationsDir(): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../migrations");
}

/**
 * Applies SQL migrations in lexical order under a session-scoped PostgreSQL
 * advisory lock, tracking SHA-256 checksums in `schema_migrations`.
 */
export async function runMigrations(
  pool: Pool,
  migrationsDir: string = defaultMigrationsDir()
): Promise<MigrationResult> {
  const entries = await readdir(migrationsDir);
  const files = entries
    .filter((name) => name.endsWith(".sql"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const applied: string[] = [];
  const skipped: string[] = [];

  const client: PoolClient = await pool.connect();
  let lockAcquired = false;

  try {
    await client.query(`SELECT pg_advisory_lock(${MIGRATION_ADVISORY_LOCK_ID})`);
    lockAcquired = true;

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const existingRes = await client.query<{ filename: string; checksum: string }>(
      "SELECT filename, checksum FROM schema_migrations"
    );
    const existing = new Map<string, string>();
    for (const row of existingRes.rows) {
      existing.set(row.filename, row.checksum);
    }

    for (const filename of files) {
      const fullPath = path.join(migrationsDir, filename);
      const sql = await readFile(fullPath, "utf8");
      const checksum = sha256Hex(sql);

      const previousChecksum = existing.get(filename);
      if (previousChecksum !== undefined) {
        if (previousChecksum !== checksum) {
          throw new Error(
            `Migration checksum mismatch for ${filename}: recorded ${previousChecksum}, computed ${checksum}`
          );
        }
        skipped.push(filename);
        continue;
      }

      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)",
          [filename, checksum]
        );
        await client.query("COMMIT");
        applied.push(filename);
      } catch (err) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw err;
      }
    }

    return { applied, skipped };
  } finally {
    if (lockAcquired) {
      await client
        .query(`SELECT pg_advisory_unlock(${MIGRATION_ADVISORY_LOCK_ID})`)
        .catch(() => undefined);
    }
    client.release();
  }
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || !databaseUrl.trim()) {
    throw new Error("DATABASE_URL is required to run migrations");
  }
  const migrationsDirArg = process.argv[2];
  const { Pool: PgPool } = await import("pg");
  const pool = new PgPool({
    connectionString: databaseUrl,
    max: 1,
    application_name: "velocanvas-migrate",
  });
  try {
    const result = await runMigrations(pool, migrationsDirArg);
    console.log(
      `[velocanvas-db] Migrations complete: applied=${result.applied.length} skipped=${result.skipped.length}`
    );
    if (result.applied.length > 0) {
      console.log(`[velocanvas-db] Applied: ${result.applied.join(", ")}`);
    }
  } finally {
    await pool.end();
  }
}

const isEntrypoint = (() => {
  if (!process.argv[1]) return false;
  try {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();

if (isEntrypoint) {
  main().catch((err) => {
    console.error("[velocanvas-db] Migration failed:", err);
    process.exit(1);
  });
}
