import crypto from "node:crypto";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import type { BoardRole } from "@velocanvas/sync";
import {
  consumeWsTicket,
  extractBearerToken,
  isOriginAllowed,
  isShareTokenActive,
  issueWsTicket,
  parseAllowedOrigins,
  TicketReplayCache,
  timingSafeEqualStr,
  VALID_BOARD_ROLES,
  verifyShareJwt,
  verifyWsTicket,
} from "./auth.js";
import {
  BlobValidationError,
  DEFAULT_MAX_BLOB_BYTES,
  DEFAULT_MAX_CONCURRENT_UPLOADS,
  DiskBlobStore,
  sanitizeFileName,
} from "./blob-store.js";
import { initTelemetryIfEnabled, SyncMetrics } from "./metrics.js";
import { RoomPersistence } from "./persistence.js";
import { PostgresStorageAdapter, type PgPoolLike } from "./postgres-adapter.js";
import { RedisPubSubAdapter } from "./redis-bus.js";
import {
  DEFAULT_HEARTBEAT_INTERVAL_MS,
  DEFAULT_IDLE_EVICT_MS,
  DEFAULT_MAX_MSGS_PER_SEC,
  RoomManager,
  type ClusterSyncBus,
} from "./room-manager.js";
import { S3BlobStore } from "./s3-blob-store.js";

export const MAX_WS_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MiB
const MAX_TICKET_BODY_BYTES = 16 * 1024;

export interface SyncServerOptions {
  port?: number;
  host?: string;
  dataDir?: string;
  maxBlobBytes?: number;
  maxConcurrentUploads?: number;
  storageBackend?: "disk" | "postgres";
  databaseUrl?: string;
  blobBackend?: "disk" | "s3";
  redisUrl?: string;
  roomPasscode?: string;
  syncServerSecret?: string;
  ticketSecret?: string;
  jwtPublicKey?: string;
  allowedOrigins?: string[];
  allowAnonymousRooms?: boolean;
  allowEmptyOrigin?: boolean;
  idleEvictMs?: number;
  heartbeatIntervalMs?: number;
  maxMsgsPerSec?: number;
  metricsToken?: string;
  metricsPort?: number;
  clusterBus?: ClusterSyncBus;
  persistence?: RoomPersistence | PostgresStorageAdapter;
  blobStore?: DiskBlobStore;
  s3BlobStore?: S3BlobStore;
}

export interface SyncServerInstance {
  server: http.Server;
  metricsServer: http.Server | null;
  wss: WebSocketServer;
  roomManager: RoomManager;
  persistence: RoomPersistence | PostgresStorageAdapter;
  blobStore: DiskBlobStore;
  s3BlobStore: S3BlobStore | null;
  metrics: SyncMetrics;
  start(): Promise<{ port: number; host: string; metricsPort?: number }>;
  close(): Promise<void>;
}

interface BlobAuthContext {
  role: BoardRole;
  roomId?: string;
  userId?: string;
  shareId?: string;
}

function readLimitedJson(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on("data", (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.byteLength;
      if (total > maxBytes) {
        fail(new BlobValidationError("Request body too large", 413));
        req.resume();
        return;
      }
      chunks.push(buf);
    });

    req.on("error", (err) => fail(err));
    req.on("end", () => {
      if (settled) return;
      settled = true;
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw.trim() ? JSON.parse(raw) : {});
      } catch {
        reject(new BlobValidationError("Invalid JSON body", 400));
      }
    });
  });
}

function applyCorsHeaders(
  req: IncomingMessage,
  res: ServerResponse,
  allowedOrigins: readonly string[]
): void {
  res.setHeader("Vary", "Origin");
  const origin = req.headers.origin;
  if (origin && isOriginAllowed(origin, allowedOrigins, false)) {
    res.setHeader("Access-Control-Allow-Origin", new URL(origin).origin);
    res.setHeader("Access-Control-Allow-Methods", "GET, PUT, POST, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-VeloCanvas-Filename, X-VeloCanvas-Board-Id"
    );
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }
}

function rejectUpgrade(socket: import("node:stream").Duplex, status: "403 Forbidden" | "404 Not Found"): void {
  try {
    socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
  } catch {
    // Ignore socket write errors on teardown
  }
  socket.destroy();
}

export async function createSyncServer(options: SyncServerOptions = {}): Promise<SyncServerInstance> {
  const isProd = process.env.NODE_ENV === "production";
  const port = options.port ?? Number(process.env.PORT ?? 4444);
  const host = options.host ?? process.env.HOST ?? "0.0.0.0";
  const dataDir = options.dataDir ?? process.env.DATA_DIR ?? path.resolve(process.cwd(), "data");
  const maxBlobBytes = options.maxBlobBytes ?? Number(process.env.MAX_BLOB_BYTES ?? DEFAULT_MAX_BLOB_BYTES);
  const maxConcurrentUploads =
    options.maxConcurrentUploads ?? Number(process.env.MAX_CONCURRENT_UPLOADS ?? DEFAULT_MAX_CONCURRENT_UPLOADS);

  const storageBackend =
    options.storageBackend ??
    ((process.env.STORAGE_BACKEND ?? "disk").toLowerCase() === "postgres" ? "postgres" : "disk");
  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL ?? "";
  const blobBackend =
    options.blobBackend ??
    ((process.env.BLOB_BACKEND ?? "disk").toLowerCase() === "s3" ? "s3" : "disk");
  const redisUrl = options.redisUrl ?? process.env.REDIS_URL ?? "";

  const serverSecret =
    options.syncServerSecret ??
    options.roomPasscode ??
    process.env.SYNC_SERVER_SECRET ??
    process.env.ROOM_PASSCODE ??
    "";

  let ticketSecret = options.ticketSecret ?? process.env.TICKET_SECRET ?? serverSecret;
  if (!ticketSecret) {
    if (isProd) {
      throw new Error("TICKET_SECRET or SYNC_SERVER_SECRET is required in production");
    }
    ticketSecret = crypto.randomBytes(32).toString("hex");
    console.warn("[velocanvas-sync] TICKET_SECRET unset; using ephemeral dev secret (do not use in production)");
  }

  const jwtPublicKey = options.jwtPublicKey ?? process.env.JWT_PUBLIC_KEY ?? "";
  const allowedOrigins =
    options.allowedOrigins !== undefined
      ? options.allowedOrigins.filter((o) => o.trim() !== "*")
      : parseAllowedOrigins(process.env.ALLOWED_ORIGINS ?? (isProd ? "" : "http://localhost:3000"));
  const allowAnonymousRooms =
    options.allowAnonymousRooms ?? process.env.ALLOW_ANONYMOUS_ROOMS === "true";
  const allowEmptyOrigin = options.allowEmptyOrigin ?? process.env.ALLOW_EMPTY_ORIGIN === "true";
  const metricsToken = options.metricsToken ?? process.env.METRICS_TOKEN ?? process.env.METRICS_BEARER_TOKEN ?? "";
  const metricsPort = options.metricsPort ?? (process.env.METRICS_PORT ? Number(process.env.METRICS_PORT) : undefined);

  const metrics = new SyncMetrics();
  const replayCache = new TicketReplayCache();

  let persistence: RoomPersistence | PostgresStorageAdapter;
  let pgPool: PgPoolLike | null = null;
  if (options.persistence) {
    persistence = options.persistence;
    if (persistence instanceof PostgresStorageAdapter) {
      pgPool = persistence.getPool();
    }
  } else if (storageBackend === "postgres") {
    if (!databaseUrl) {
      throw new Error("DATABASE_URL is required when STORAGE_BACKEND=postgres");
    }
    const pgAdapter = await PostgresStorageAdapter.fromConnectionString(databaseUrl, { metrics });
    persistence = pgAdapter;
    pgPool = pgAdapter.getPool();
  } else {
    const diskPersistence = new RoomPersistence(dataDir);
    await diskPersistence.init();
    persistence = diskPersistence;
  }

  const blobStore = options.blobStore ?? new DiskBlobStore(dataDir, { maxBlobBytes, maxConcurrentUploads });
  if (blobBackend === "disk" && !options.blobStore) {
    await blobStore.init();
  }

  let s3BlobStore: S3BlobStore | null = options.s3BlobStore ?? null;
  if (!s3BlobStore && blobBackend === "s3") {
    const bucket = process.env.S3_BUCKET ?? "";
    s3BlobStore = await S3BlobStore.fromConfig({
      bucket,
      region: process.env.S3_REGION,
      endpoint: process.env.S3_ENDPOINT,
      accessKeyId: process.env.S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
      maxBlobBytes,
    });
  }

  let clusterBus: ClusterSyncBus | undefined = options.clusterBus;
  if (!clusterBus && redisUrl) {
    clusterBus = await RedisPubSubAdapter.fromUrl(redisUrl);
  }

  const roomManager = new RoomManager(persistence, {
    idleEvictMs: options.idleEvictMs ?? Number(process.env.IDLE_EVICT_MS ?? DEFAULT_IDLE_EVICT_MS),
    heartbeatIntervalMs:
      options.heartbeatIntervalMs ?? Number(process.env.HEARTBEAT_INTERVAL_MS ?? DEFAULT_HEARTBEAT_INTERVAL_MS),
    maxMsgsPerSec: options.maxMsgsPerSec ?? Number(process.env.MAX_MSGS_PER_SEC ?? DEFAULT_MAX_MSGS_PER_SEC),
    clusterBus,
    metrics,
  });

  const handleMetrics = (req: IncomingMessage, res: ServerResponse): void => {
    if (metricsToken) {
      const token = extractBearerToken(req);
      if (!token || !timingSafeEqualStr(token, metricsToken)) {
        metrics.incAuthRejection("metrics_unauthorized");
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Unauthorized" }));
        return;
      }
    }
    const body = metrics.renderPrometheus(roomManager.getStats());
    res.writeHead(200, { "Content-Type": "text/plain; version=0.0.4; charset=utf-8" });
    res.end(body);
  };

  const getRegion = (): string =>
    process.env.RAILWAY_REPLICA_REGION ?? process.env.SYNC_REGION ?? "eu-ams";

  const handleReady = async (res: ServerResponse): Promise<void> => {
    const [storageOk, postgresOk, blobOk, redisOk] = await Promise.all([
      persistence.healthCheck ? persistence.healthCheck() : Promise.resolve(true),
      pgPool
        ? pgPool.query("SELECT 1").then(
            () => true,
            () => false
          )
        : Promise.resolve(storageBackend !== "postgres"),
      s3BlobStore ? s3BlobStore.healthCheck() : blobStore.healthCheck(),
      clusterBus ? clusterBus.healthCheck() : Promise.resolve(true),
    ]);
    const ready = storageOk && postgresOk && blobOk && redisOk;
    const postgresStatus = pgPool
      ? postgresOk
        ? "ok"
        : "error"
      : storageBackend === "postgres"
        ? "error"
        : "not_configured";
    const redisStatus = clusterBus
      ? redisOk
        ? "ok"
        : "error"
      : "not_configured";
    res.writeHead(ready ? 200 : 503, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        status: ready ? "ready" : "degraded",
        region: getRegion(),
        storageBackend,
        blobBackend,
        postgres: postgresStatus,
        redis: redisStatus,
        checks: {
          storage: storageOk,
          postgres: postgresOk,
          blob: blobOk,
          redis: redisOk,
        },
      })
    );
  };

  const authenticateBlobRequest = async (req: IncomingMessage): Promise<BlobAuthContext | null> => {
    const token = extractBearerToken(req);
    if (!token) return null;

    if (serverSecret && timingSafeEqualStr(token, serverSecret)) {
      return { role: "owner" };
    }

    // Validate unexpired WS ticket WITHOUT consuming the single-use WS upgrade JTI
    const ticketClaims = verifyWsTicket(token, ticketSecret, { consumeJti: false });
    if (ticketClaims) {
      return {
        role: ticketClaims.role,
        roomId: ticketClaims.roomId,
        userId: ticketClaims.sub,
      };
    }

    if (jwtPublicKey) {
      const shareClaims = verifyShareJwt(token, jwtPublicKey);
      if (shareClaims) {
        if (pgPool) {
          const active = await isShareTokenActive(pgPool, shareClaims.shareId, shareClaims.boardId);
          if (!active) return null;
        }
        return {
          role: "viewer",
          roomId: shareClaims.boardId,
          shareId: shareClaims.shareId,
        };
      }
    }

    return null;
  };

  const server = http.createServer(async (req, res) => {
    applyCorsHeaders(req, res, allowedOrigins);
    res.setHeader("X-Content-Type-Options", "nosniff");

    if (req.method === "OPTIONS") {
      if (req.headers.origin && !isOriginAllowed(req.headers.origin, allowedOrigins, false)) {
        res.writeHead(403);
        res.end("Origin not allowed");
        return;
      }
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

    if (url.pathname === "/health" && req.method === "GET") {
      const stats = roomManager.getStats();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          status: "ok",
          region: getRegion(),
          storageBackend,
          blobBackend,
          ...stats,
        })
      );
      return;
    }

    if (url.pathname === "/ready" && req.method === "GET") {
      await handleReady(res);
      return;
    }

    if (url.pathname === "/metrics" && req.method === "GET") {
      handleMetrics(req, res);
      return;
    }

    if (url.pathname === "/tickets" && req.method === "POST") {
      if (serverSecret) {
        const bearer = extractBearerToken(req);
        if (!bearer || !timingSafeEqualStr(bearer, serverSecret)) {
          metrics.incAuthRejection("invalid_ticket_secret");
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Unauthorized" }));
          return;
        }
      } else if (!allowAnonymousRooms) {
        metrics.incAuthRejection("anonymous_disabled");
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Ticket issuance disabled (set SYNC_SERVER_SECRET or ALLOW_ANONYMOUS_ROOMS=true)" }));
        return;
      }

      let body: Record<string, unknown>;
      try {
        const parsed = await readLimitedJson(req, MAX_TICKET_BODY_BYTES);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new BlobValidationError("Body must be a JSON object", 400);
        }
        body = parsed as Record<string, unknown>;
      } catch (err) {
        const status = err instanceof BlobValidationError ? err.status : 400;
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: (err as Error).message }));
        return;
      }

      const roomId = typeof body.roomId === "string" ? body.roomId.trim() : "";
      const role = typeof body.role === "string" ? body.role : "editor";
      const sub = typeof body.sub === "string" && body.sub.trim() ? body.sub.trim().slice(0, 128) : "anonymous";
      const ttlSec = typeof body.ttlSec === "number" && Number.isFinite(body.ttlSec) ? body.ttlSec : 120;

      if (!roomId || roomId.length > 256) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid roomId" }));
        return;
      }
      if (!VALID_BOARD_ROLES.has(role as BoardRole)) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid role" }));
        return;
      }

      const issued = issueWsTicket(
        { sub, roomId, role: role as BoardRole },
        ticketSecret,
        ttlSec
      );
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ticket: issued.ticket,
          expiresAt: issued.expiresAt,
          role: issued.payload.role,
          roomId: issued.payload.roomId,
        })
      );
      return;
    }

    const blobMatch = url.pathname.match(/^\/blobs\/([a-f0-9]{64})$/i);
    if (blobMatch) {
      const hash = blobMatch[1]!.toLowerCase();
      const auth = await authenticateBlobRequest(req);
      if (!auth) {
        metrics.incAuthRejection("blob_unauthorized");
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Unauthorized" }));
        return;
      }

      const requestedBoardId =
        url.searchParams.get("boardId") ??
        (typeof req.headers["x-velocanvas-board-id"] === "string"
          ? req.headers["x-velocanvas-board-id"]
          : undefined);
      if (auth.roomId && requestedBoardId && auth.roomId !== requestedBoardId) {
        metrics.incAuthRejection("blob_board_mismatch");
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Forbidden for requested board" }));
        return;
      }
      const scopedBoardId = auth.roomId ?? requestedBoardId;

      if (req.method === "GET") {
        if (s3BlobStore && scopedBoardId) {
          const downloadUrl = await s3BlobStore.presignDownload(
            scopedBoardId,
            hash,
            sanitizeFileName(url.searchParams.get("filename") ?? hash)
          );
          if (!downloadUrl) {
            res.writeHead(404, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Blob not found" }));
            return;
          }
          res.writeHead(302, {
            Location: downloadUrl,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
          });
          res.end();
          return;
        }

        const record = await blobStore.getStream(hash, scopedBoardId);
        if (!record) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Blob not found" }));
          return;
        }
        const safeName = sanitizeFileName(record.meta.fileName);
        metrics.incBlobBytes("download", record.meta.size);
        res.writeHead(200, {
          "Content-Type": record.meta.mimeType,
          "Content-Length": String(record.meta.size),
          "X-Content-Type-Options": "nosniff",
          "Content-Disposition": `attachment; filename="${safeName}"`,
          "Cache-Control": "private, max-age=3600",
        });
        record.stream.on("error", () => {
          if (!res.headersSent) {
            res.writeHead(500);
          }
          res.destroy();
        });
        record.stream.pipe(res);
        return;
      }

      if (req.method === "PUT") {
        if (s3BlobStore) {
          res.writeHead(405, { "Content-Type": "application/json", Connection: "close" });
          res.end(JSON.stringify({ error: "Direct PUT is disabled when BLOB_BACKEND=s3; use presigned upload URL" }));
          req.resume();
          return;
        }
        if (auth.role === "viewer" || auth.role === "commenter") {
          metrics.incAuthRejection("blob_put_forbidden_role");
          res.writeHead(403, { "Content-Type": "application/json", Connection: "close" });
          res.end(JSON.stringify({ error: "Insufficient role for blob upload" }));
          req.resume();
          return;
        }

        try {
          const mimeType = String(req.headers["content-type"] ?? "application/octet-stream");
          const rawFileNameHeader = String(req.headers["x-velocanvas-filename"] ?? hash);
          let decodedName = rawFileNameHeader;
          try {
            decodedName = decodeURIComponent(rawFileNameHeader);
          } catch {
            decodedName = rawFileNameHeader;
          }

          const meta = await blobStore.putStream(hash, req, mimeType, decodedName, maxBlobBytes, scopedBoardId);
          metrics.incBlobBytes("upload", meta.size);
          res.writeHead(201, { "Content-Type": "application/json" });
          res.end(JSON.stringify(meta));
        } catch (err) {
          const status = err instanceof BlobValidationError ? err.status : 400;
          metrics.incBlobError(String(status));
          if (!res.headersSent) {
            res.writeHead(status, { "Content-Type": "application/json", Connection: "close" });
            res.end(JSON.stringify({ error: (err as Error).message }));
          }
          req.resume();
        }
        return;
      }

      res.writeHead(405, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Method not allowed" }));
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not Found" }));
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_PAYLOAD_BYTES });

  server.on("upgrade", (req, socket, head) => {
    void (async () => {
      const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
      const roomMatch = url.pathname.match(/^\/rooms\/([^/]+)$/);
      if (!roomMatch) {
        rejectUpgrade(socket, "404 Not Found");
        return;
      }

      if (!isOriginAllowed(req.headers.origin, allowedOrigins, allowEmptyOrigin)) {
        metrics.incAuthRejection("disallowed_origin");
        rejectUpgrade(socket, "403 Forbidden");
        return;
      }

      let roomId: string;
      try {
        roomId = decodeURIComponent(roomMatch[1]!);
      } catch {
        rejectUpgrade(socket, "404 Not Found");
        return;
      }

      // Strictly require signed ticket (?ticket= / Authorization: Bearer) or revocable Ed25519 ?share= JWT.
      // Never accept ?pass= or ?mode=view bypasses.
      const ticketParam = url.searchParams.get("ticket") ?? extractBearerToken(req);
      const shareParam = url.searchParams.get("share");

      let role: BoardRole | null = null;
      let userId: string | undefined;
      let shareId: string | undefined;

      if (ticketParam) {
        if (pgPool) {
          const claims = verifyWsTicket(ticketParam, ticketSecret, {
            expectedRoomId: roomId,
            consumeJti: false,
          });
          if (!claims) {
            metrics.incAuthRejection("invalid_ticket");
            rejectUpgrade(socket, "403 Forbidden");
            return;
          }
          const consumed = await consumeWsTicket(pgPool, claims.jti, roomId);
          if (!consumed) {
            metrics.incAuthRejection("invalid_or_replayed_ticket");
            rejectUpgrade(socket, "403 Forbidden");
            return;
          }
          role = consumed.role;
          userId = consumed.userId;
        } else {
          const claims = verifyWsTicket(ticketParam, ticketSecret, {
            expectedRoomId: roomId,
            replayCache,
            consumeJti: true,
          });
          if (!claims) {
            metrics.incAuthRejection("invalid_or_replayed_ticket");
            rejectUpgrade(socket, "403 Forbidden");
            return;
          }
          role = claims.role;
          userId = claims.sub;
        }
      } else if (shareParam && jwtPublicKey) {
        const shareClaims = verifyShareJwt(shareParam, jwtPublicKey);
        if (!shareClaims || shareClaims.boardId !== roomId) {
          metrics.incAuthRejection("invalid_share");
          rejectUpgrade(socket, "403 Forbidden");
          return;
        }
        if (pgPool) {
          const active = await isShareTokenActive(pgPool, shareClaims.shareId, roomId);
          if (!active) {
            metrics.incAuthRejection("revoked_share");
            rejectUpgrade(socket, "403 Forbidden");
            return;
          }
        }
        role = "viewer";
        shareId = shareClaims.shareId;
      } else {
        metrics.incAuthRejection("missing_credentials");
        rejectUpgrade(socket, "403 Forbidden");
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        void roomManager.handleConnection(roomId, ws, {
          role: role!,
          userId,
          shareId,
        });
      });
    })().catch((err) => {
      console.error("[velocanvas-sync] Upgrade error:", (err as Error).message);
      rejectUpgrade(socket, "403 Forbidden");
    });
  });

  let metricsServer: http.Server | null = null;
  if (metricsPort !== undefined && Number.isFinite(metricsPort) && metricsPort > 0 && metricsPort !== port) {
    metricsServer = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
      if (url.pathname === "/metrics" && req.method === "GET") {
        handleMetrics(req, res);
        return;
      }
      if (url.pathname === "/health" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            status: "ok",
            region: getRegion(),
            storageBackend,
            blobBackend,
            ...roomManager.getStats(),
          })
        );
        return;
      }
      if (url.pathname === "/ready" && req.method === "GET") {
        void handleReady(res);
        return;
      }
      res.writeHead(404);
      res.end("Not Found");
    });
  }

  return {
    server,
    metricsServer,
    wss,
    roomManager,
    persistence,
    blobStore,
    s3BlobStore,
    metrics,
    async start() {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          server.removeListener("error", reject);
          resolve();
        });
      });
      const addr = server.address();
      const boundPort = typeof addr === "object" && addr ? addr.port : port;

      let boundMetricsPort: number | undefined;
      if (metricsServer) {
        await new Promise<void>((resolve, reject) => {
          metricsServer!.once("error", reject);
          metricsServer!.listen(metricsPort, host, () => {
            metricsServer!.removeListener("error", reject);
            resolve();
          });
        });
        const mAddr = metricsServer.address();
        boundMetricsPort = typeof mAddr === "object" && mAddr ? mAddr.port : metricsPort;
      }

      console.log(
        `[velocanvas-sync] Listening on http://${host}:${boundPort} (storage: ${storageBackend}, blobs: ${blobBackend}, data: ${dataDir})`
      );
      return { port: boundPort, host, metricsPort: boundMetricsPort };
    },
    async close() {
      await roomManager.shutdown();
      await new Promise<void>((resolve) => {
        wss.close(() => resolve());
      });
      if (metricsServer) {
        await new Promise<void>((resolve) => {
          metricsServer!.close(() => resolve());
        });
      }
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
      if (persistence instanceof PostgresStorageAdapter) {
        await persistence.close().catch(() => undefined);
      }
    },
  };
}

async function main(): Promise<void> {
  const stopTelemetry = await initTelemetryIfEnabled();
  const instance = await createSyncServer();
  await instance.start();

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log("[velocanvas-sync] Shutting down gracefully...");
    await instance.close();
    if (stopTelemetry) {
      await stopTelemetry().catch(() => undefined);
    }
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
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
  void main();
}
