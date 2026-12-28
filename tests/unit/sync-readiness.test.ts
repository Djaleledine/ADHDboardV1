import http from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  decodeSignal,
  encodeSignal,
  VALID_SIGNAL_KINDS,
  type SignalKind,
} from "@velocanvas/sync";
import {
  createSyncServer,
  type SyncServerInstance,
} from "../../apps/sync-server/src/index";
import { PostgresStorageAdapter, type PgPoolLike } from "../../apps/sync-server/src/postgres-adapter";

const activeServers: SyncServerInstance[] = [];
const tempDirs: string[] = [];

async function httpGetJson(
  url: string
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<
            string,
            unknown
          >;
          resolve({ status: res.statusCode ?? 0, body: parsed });
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on("error", reject);
  });
}

afterEach(async () => {
  while (activeServers.length > 0) {
    const srv = activeServers.pop();
    if (srv) await srv.close();
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
  delete process.env.RAILWAY_REPLICA_REGION;
  delete process.env.SYNC_REGION;
});

describe("Sync protocol companion and workshop signals", () => {
  const extendedKinds: SignalKind[] = [
    "companion-pair",
    "companion-focus",
    "companion-cue-fire",
    "companion-slide",
    "companion-laser",
    "workshop-vote",
    "workshop-timer",
    "workshop-bring-all",
  ];

  it("exposes all base and extended signal kinds in VALID_SIGNAL_KINDS", () => {
    const baseKinds: SignalKind[] = ["join", "leave", "offer", "answer", "ice"];
    for (const kind of [...baseKinds, ...extendedKinds]) {
      expect(VALID_SIGNAL_KINDS.has(kind)).toBe(true);
    }
    expect(VALID_SIGNAL_KINDS.has("unknown-signal")).toBe(false);
  });

  it("round-trips all 8 companion and workshop SignalKind values via encodeSignal/decodeSignal", () => {
    for (const kind of extendedKinds) {
      const envelope = {
        fromId: "peer-pc-1",
        toId: "*" as const,
        kind,
        data: { ts: 1735425000000, kind },
      };
      const encoded = encodeSignal(envelope);
      const decoded = decodeSignal(encoded);
      expect(decoded).toEqual(envelope);
    }
  });
});

describe("Sync server /health and /ready endpoints", () => {
  it("reports region and returns 200 when Postgres SELECT 1 succeeds", async () => {
    process.env.SYNC_REGION = "eu-ams";
    const dataDir = await mkdtemp(path.join(os.tmpdir(), "vc-sync-ok-"));
    tempDirs.push(dataDir);

    let selectOneCalls = 0;
    const fakePool: PgPoolLike = {
      async query(text: string) {
        if (text.trim().toUpperCase() === "SELECT 1") {
          selectOneCalls += 1;
        }
        return { rows: [{ "?column?": 1 }], rowCount: 1 };
      },
      async connect() {
        return {
          query: fakePool.query,
          release() {
            // no-op
          },
        };
      },
      async end() {
        // no-op
      },
    };

    const instance = await createSyncServer({
      port: 0,
      host: "127.0.0.1",
      dataDir,
      storageBackend: "postgres",
      persistence: new PostgresStorageAdapter(fakePool),
      ticketSecret: "test-secret-key",
    });
    activeServers.push(instance);
    const { port } = await instance.start();

    const health = await httpGetJson(`http://127.0.0.1:${port}/health`);
    expect(health.status).toBe(200);
    expect(health.body.status).toBe("ok");
    expect(health.body.region).toBe("eu-ams");

    const ready = await httpGetJson(`http://127.0.0.1:${port}/ready`);
    expect(ready.status).toBe(200);
    expect(ready.body.status).toBe("ready");
    expect(ready.body.region).toBe("eu-ams");
    expect(ready.body.storageBackend).toBe("postgres");
    expect(ready.body.postgres).toBe("ok");
    expect(selectOneCalls).toBeGreaterThanOrEqual(1);
  });

  it("returns 503 degraded when Postgres SELECT 1 fails", async () => {
    process.env.RAILWAY_REPLICA_REGION = "europe-west4";
    const dataDir = await mkdtemp(path.join(os.tmpdir(), "vc-sync-fail-"));
    tempDirs.push(dataDir);

    const failingPool: PgPoolLike = {
      async query() {
        throw new Error("connection refused");
      },
      async connect() {
        throw new Error("connection refused");
      },
      async end() {
        // no-op
      },
    };

    const instance = await createSyncServer({
      port: 0,
      host: "127.0.0.1",
      dataDir,
      storageBackend: "postgres",
      persistence: new PostgresStorageAdapter(failingPool),
      ticketSecret: "test-secret-key",
    });
    activeServers.push(instance);
    const { port } = await instance.start();

    const ready = await httpGetJson(`http://127.0.0.1:${port}/ready`);
    expect(ready.status).toBe(503);
    expect(ready.body.status).toBe("degraded");
    expect(ready.body.region).toBe("europe-west4");
    expect(ready.body.postgres).toBe("error");
    expect((ready.body.checks as Record<string, unknown>).postgres).toBe(false);
  });
});
