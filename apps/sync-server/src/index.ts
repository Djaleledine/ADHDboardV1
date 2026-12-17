import http from "node:http";
import path from "node:path";
import { WebSocketServer } from "ws";
import { DiskBlobStore } from "./blob-store.js";
import { RoomPersistence } from "./persistence.js";
import { RoomManager } from "./room-manager.js";

const PORT = Number(process.env.PORT ?? 4444);
const HOST = process.env.HOST ?? "0.0.0.0";
const DATA_DIR = process.env.DATA_DIR ?? path.resolve(process.cwd(), "data");
const MAX_BLOB_BYTES = Number(process.env.MAX_BLOB_BYTES ?? 50 * 1024 * 1024); // 50 MB
const ROOM_PASSCODE = process.env.ROOM_PASSCODE ?? "";

async function main() {
  const persistence = new RoomPersistence(DATA_DIR);
  const blobStore = new DiskBlobStore(DATA_DIR);
  await Promise.all([persistence.init(), blobStore.init()]);

  const roomManager = new RoomManager(persistence);

  const server = http.createServer(async (req, res) => {
    // Permissive CORS for local-first web clients
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, PUT, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-VeloCanvas-Filename");

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

    if (url.pathname === "/health") {
      const stats = roomManager.getStats();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", ...stats }));
      return;
    }

    const blobMatch = url.pathname.match(/^\/blobs\/([a-f0-9]{64})$/i);
    if (blobMatch) {
      const hash = blobMatch[1]!;
      if (req.method === "GET") {
        const record = await blobStore.get(hash);
        if (!record) {
          res.writeHead(404);
          res.end("Blob not found");
          return;
        }
        res.writeHead(200, {
          "Content-Type": record.meta.mimeType,
          "Content-Length": String(record.data.byteLength),
          "Cache-Control": "public, max-age=31536000, immutable",
          "X-VeloCanvas-Filename": encodeURIComponent(record.meta.fileName),
        });
        res.end(record.data);
        return;
      }

      if (req.method === "PUT") {
        const chunks: Buffer[] = [];
        let total = 0;
        for await (const chunk of req) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          total += buf.byteLength;
          if (total > MAX_BLOB_BYTES) {
            res.writeHead(413);
            res.end("Blob exceeds MAX_BLOB_BYTES");
            return;
          }
          chunks.push(buf);
        }
        try {
          const mimeType = String(req.headers["content-type"] ?? "application/octet-stream");
          const fileName = decodeURIComponent(String(req.headers["x-velocanvas-filename"] ?? hash));
          const meta = await blobStore.put(hash, Buffer.concat(chunks), mimeType, fileName);
          res.writeHead(201, { "Content-Type": "application/json" });
          res.end(JSON.stringify(meta));
        } catch (err) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: (err as Error).message }));
        }
        return;
      }
    }

    res.writeHead(404);
    res.end("Not Found");
  });

  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    const roomMatch = url.pathname.match(/^\/rooms\/([^/]+)$/);
    if (!roomMatch) {
      socket.destroy();
      return;
    }
    const roomId = decodeURIComponent(roomMatch[1]!);
    const readOnly = url.searchParams.get("mode") === "view";
    const pass = url.searchParams.get("pass") ?? "";
    if (ROOM_PASSCODE && !readOnly && pass !== ROOM_PASSCODE) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      void roomManager.handleConnection(roomId, ws, { readOnly });
    });
  });

  server.listen(PORT, HOST, () => {
    console.log(`[adhdboard-sync] Listening on http://${HOST}:${PORT} (data: ${DATA_DIR})`);
  });

  const shutdown = async () => {
    console.log("[adhdboard-sync] Shutting down gracefully...");
    wss.close();
    await roomManager.flushAll();
    server.close(() => process.exit(0));
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

void main();
