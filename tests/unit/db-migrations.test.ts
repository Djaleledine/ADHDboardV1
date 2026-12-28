import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Pool, PoolClient } from "pg";
import { afterEach, describe, expect, it } from "vitest";
import {
  MIGRATION_ADVISORY_LOCK_ID,
  runMigrations,
} from "../../packages/db/src/migrate";

interface MockMigrationDb {
  pool: Pool;
  queries: { sql: string; values?: unknown[] }[];
  rows: Map<string, string>;
  lockHeld: boolean;
  released: boolean;
}

function createMockMigrationDb(options?: { failOnSqlContains?: string }): MockMigrationDb {
  const rows = new Map<string, string>();
  const pendingRows = new Map<string, string>();
  const queries: { sql: string; values?: unknown[] }[] = [];
  let inTx = false;
  let lockHeld = false;
  let released = false;

  const client = {
    async query(text: string, values?: unknown[]) {
      const normalized = text.trim();
      queries.push({ sql: normalized, values });

      if (normalized.includes(`pg_advisory_lock(${MIGRATION_ADVISORY_LOCK_ID})`)) {
        lockHeld = true;
        return { rows: [], rowCount: 1 };
      }
      if (normalized.includes(`pg_advisory_unlock(${MIGRATION_ADVISORY_LOCK_ID})`)) {
        lockHeld = false;
        return { rows: [], rowCount: 1 };
      }
      if (normalized === "BEGIN") {
        inTx = true;
        pendingRows.clear();
        return { rows: [], rowCount: 0 };
      }
      if (normalized === "COMMIT") {
        for (const [k, v] of pendingRows.entries()) {
          rows.set(k, v);
        }
        pendingRows.clear();
        inTx = false;
        return { rows: [], rowCount: 0 };
      }
      if (normalized === "ROLLBACK") {
        pendingRows.clear();
        inTx = false;
        return { rows: [], rowCount: 0 };
      }
      if (normalized.startsWith("SELECT filename, checksum FROM schema_migrations")) {
        return {
          rows: Array.from(rows.entries()).map(([filename, checksum]) => ({
            filename,
            checksum,
          })),
          rowCount: rows.size,
        };
      }
      if (normalized.startsWith("INSERT INTO schema_migrations")) {
        const filename = String(values?.[0] ?? "");
        const checksum = String(values?.[1] ?? "");
        if (inTx) {
          pendingRows.set(filename, checksum);
        } else {
          rows.set(filename, checksum);
        }
        return { rows: [], rowCount: 1 };
      }
      if (options?.failOnSqlContains && normalized.includes(options.failOnSqlContains)) {
        throw new Error(`Simulated SQL failure for ${options.failOnSqlContains}`);
      }
      return { rows: [], rowCount: 0 };
    },
    release() {
      released = true;
    },
  } as unknown as PoolClient;

  const pool = {
    async connect() {
      return client;
    },
  } as unknown as Pool;

  return {
    pool,
    queries,
    rows,
    get lockHeld() {
      return lockHeld;
    },
    get released() {
      return released;
    },
  };
}

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe("Database migrations", () => {
  const realMigrationsDir = path.resolve(
    process.cwd(),
    "packages/db/migrations"
  );

  it("applies real migrations in lexical order and is idempotent on re-run", async () => {
    const db = createMockMigrationDb();

    const first = await runMigrations(db.pool, realMigrationsDir);
    expect(first.applied).toEqual([
      "0001_init.sql",
      "0002_eu_prod_auth_billing_companion.sql",
    ]);
    expect(first.skipped).toEqual([]);
    expect(db.lockHeld).toBe(false);
    expect(db.released).toBe(true);
    expect(
      db.queries.some((q) =>
        q.sql.includes(`pg_advisory_lock(${MIGRATION_ADVISORY_LOCK_ID})`)
      )
    ).toBe(true);
    expect(
      db.queries.some((q) =>
        q.sql.includes(`pg_advisory_unlock(${MIGRATION_ADVISORY_LOCK_ID})`)
      )
    ).toBe(true);

    const sql0002 = await readFile(
      path.join(realMigrationsDir, "0002_eu_prod_auth_billing_companion.sql"),
      "utf8"
    );
    const expectedHash = createHash("sha256").update(sql0002, "utf8").digest("hex");
    expect(db.rows.get("0002_eu_prod_auth_billing_companion.sql")).toBe(expectedHash);

    const second = await runMigrations(db.pool, realMigrationsDir);
    expect(second.applied).toEqual([]);
    expect(second.skipped).toEqual([
      "0001_init.sql",
      "0002_eu_prod_auth_billing_companion.sql",
    ]);
  });

  it("rejects checksum drift for an already-applied migration and releases advisory lock", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "vc-mig-"));
    tempDirs.push(dir);
    await writeFile(path.join(dir, "0001_test.sql"), "SELECT 1;\n", "utf8");

    const db = createMockMigrationDb();
    await runMigrations(db.pool, dir);

    await writeFile(path.join(dir, "0001_test.sql"), "SELECT 2;\n", "utf8");
    await expect(runMigrations(db.pool, dir)).rejects.toThrow(/checksum mismatch/i);
    expect(db.lockHeld).toBe(false);
    expect(db.released).toBe(true);
  });

  it("rolls back and does not record a migration that fails mid-execution", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "vc-mig-fail-"));
    tempDirs.push(dir);
    await writeFile(path.join(dir, "0001_ok.sql"), "SELECT 1;\n", "utf8");
    await writeFile(path.join(dir, "0002_bad.sql"), "BROKEN_SQL;\n", "utf8");

    const db = createMockMigrationDb({ failOnSqlContains: "BROKEN_SQL" });
    await expect(runMigrations(db.pool, dir)).rejects.toThrow(/BROKEN_SQL/);
    expect(db.rows.has("0001_ok.sql")).toBe(true);
    expect(db.rows.has("0002_bad.sql")).toBe(false);
    expect(db.queries.some((q) => q.sql === "ROLLBACK")).toBe(true);
    expect(db.lockHeld).toBe(false);
    expect(db.released).toBe(true);
  });

  it("defines all EU production tables and idempotent columns in 0002 migration", async () => {
    const sql = await readFile(
      path.join(realMigrationsDir, "0002_eu_prod_auth_billing_companion.sql"),
      "utf8"
    );

    const requiredTables = [
      "schema_migrations",
      "user_credentials",
      "webauthn_credentials",
      "companion_pairings",
      "board_approvals",
      "guest_otp_challenges",
      "calendar_connections",
      "org_subscriptions",
      "billing_invoices",
      "consent_records",
      "dsar_jobs",
    ];
    for (const table of requiredTables) {
      expect(sql).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS\\s+${table}\\b`));
    }

    const requiredColumns = [
      "locale",
      "email_verified_at",
      "deleted_at",
      "stripe_customer_id",
      "vat_id",
      "vat_verified",
      "billing_country",
      "eu_ai_only",
      "seat_limit",
      "storage_limit_bytes",
      "brand_domain",
      "brand_logo_url",
      "brand_accent_hex",
      "require_email_otp",
      "watermark_enabled",
      "allow_export",
    ];
    for (const col of requiredColumns) {
      expect(sql).toMatch(new RegExp(`ADD COLUMN IF NOT EXISTS\\s+${col}\\b`));
    }

    expect(sql).not.toMatch(/CREATE TABLE\s+(?!IF NOT EXISTS)/i);
    expect(sql).not.toMatch(/CREATE INDEX\s+(?!IF NOT EXISTS)/i);
  });
});
