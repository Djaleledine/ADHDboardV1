#!/usr/bin/env node
/**
 * VeloCanvas Sync-Server WebSocket Load Test (Node 22 native WebSocket, zero deps).
 *
 * Usage:
 *   node scripts/load-test-sync.mjs --url=wss://sync-server-production-b9a0c251.up.railway.app --clients=200 --rooms=20 --duration=15000
 */

const args = new Map();
for (const arg of process.argv.slice(2)) {
  if (!arg.startsWith("--")) continue;
  const eq = arg.indexOf("=");
  if (eq === -1) {
    args.set(arg.slice(2), "true");
  } else {
    args.set(arg.slice(2, eq), arg.slice(eq + 1));
  }
}

const baseUrl = (args.get("url") ?? process.env.SYNC_WS_URL ?? "ws://127.0.0.1:4444").replace(/\/+$/, "");
const totalClients = Math.max(1, Number(args.get("clients") ?? 200));
const totalRooms = Math.max(1, Math.min(totalClients, Number(args.get("rooms") ?? 20)));
const durationMs = Math.max(1_000, Number(args.get("duration") ?? 10_000));
const ticket = args.get("ticket") ?? process.env.SYNC_LOAD_TEST_TICKET ?? "";
const origin = args.get("origin") ?? "https://adhdboardv1.vercel.app";

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
  return Math.round((sorted[idx] ?? 0) * 100) / 100;
}

function encodePingFrame(ts) {
  const payload = new TextEncoder().encode(String(ts));
  // Protocol framing: [MessageType.Ping = 6][len varuint][payload]
  const out = new Uint8Array(2 + payload.byteLength);
  out[0] = 6;
  out[1] = payload.byteLength;
  out.set(payload, 2);
  return out;
}

function encodeSignalFrame(fromId, toId, kind, data) {
  const payload = new TextEncoder().encode(JSON.stringify({ fromId, toId, kind, data }));
  const len = payload.byteLength;
  const lenBytes = [];
  let n = len;
  while (n >= 0x80) {
    lenBytes.push((n & 0x7f) | 0x80);
    n >>>= 7;
  }
  lenBytes.push(n);
  const out = new Uint8Array(1 + lenBytes.length + len);
  out[0] = 8; // MessageType.Signal
  out.set(lenBytes, 1);
  out.set(payload, 1 + lenBytes.length);
  return out;
}

function decodeSignalTimestamp(buf) {
  if (buf.byteLength < 3 || buf[0] !== 8) return null;
  let pos = 1;
  let len = 0;
  let shift = 0;
  while (pos < buf.byteLength) {
    const b = buf[pos++];
    len |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) break;
    shift += 7;
  }
  if (pos + len > buf.byteLength) return null;
  try {
    const text = new TextDecoder().decode(buf.subarray(pos, pos + len));
    const parsed = JSON.parse(text);
    const ts = parsed?.data?.ts;
    return typeof ts === "number" ? ts : null;
  } catch {
    return null;
  }
}

async function run() {
  if (typeof WebSocket !== "function") {
    throw new Error("Node 22+ with native WebSocket is required");
  }

  console.log(
    `[load-test] Starting: url=${baseUrl} clients=${totalClients} rooms=${totalRooms} duration=${durationMs}ms origin=${origin}`
  );

  const connectLatencies = [];
  const broadcastLatencies = [];
  let errors = 0;
  let opened = 0;
  let messagesSent = 0;
  let messagesReceived = 0;

  const sockets = [];
  const startAll = performance.now();

  const openPromises = Array.from({ length: totalClients }, (_, idx) => {
    const roomIdx = idx % totalRooms;
    const roomId = `load-room-${roomIdx}`;
    const peerId = `load-peer-${idx}`;
    const wsUrl = new URL(`${baseUrl}/rooms/${encodeURIComponent(roomId)}`);
    if (ticket) wsUrl.searchParams.set("ticket", ticket);

    const t0 = performance.now();
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      const ws = new WebSocket(wsUrl.toString());
      ws.binaryType = "arraybuffer";

      const timer = setTimeout(() => {
        errors += 1;
        try {
          ws.close();
        } catch {
          // ignore
        }
        done();
      }, 10_000);

      ws.addEventListener("open", () => {
        clearTimeout(timer);
        opened += 1;
        connectLatencies.push(performance.now() - t0);
        // Bind peerId with initial join signal
        try {
          ws.send(encodeSignalFrame(peerId, "*", "join", { ts: Date.now() }));
        } catch {
          errors += 1;
        }
        sockets.push({ ws, peerId, roomId });
        done();
      });

      ws.addEventListener("message", (event) => {
        messagesReceived += 1;
        if (event.data instanceof ArrayBuffer) {
          const ts = decodeSignalTimestamp(new Uint8Array(event.data));
          if (ts !== null) {
            const delta = Date.now() - ts;
            if (delta >= 0 && delta < 30_000) {
              broadcastLatencies.push(delta);
            }
          }
        }
      });

      ws.addEventListener("error", () => {
        clearTimeout(timer);
        errors += 1;
        done();
      });

      ws.addEventListener("close", () => {
        clearTimeout(timer);
        done();
      });
    });
  });

  await Promise.all(openPromises);

  const burstInterval = setInterval(() => {
    for (let i = 0; i < sockets.length; i += Math.max(1, Math.floor(sockets.length / 20))) {
      const entry = sockets[i];
      if (!entry || entry.ws.readyState !== WebSocket.OPEN) continue;
      try {
        entry.ws.send(encodeSignalFrame(entry.peerId, "*", "workshop-timer", { ts: Date.now() }));
        entry.ws.send(encodePingFrame(Date.now()));
        messagesSent += 2;
      } catch {
        errors += 1;
      }
    }
  }, 500);

  await new Promise((r) => setTimeout(r, durationMs));
  clearInterval(burstInterval);

  for (const { ws } of sockets) {
    try {
      ws.close(1000, "load-test-done");
    } catch {
      // ignore
    }
  }

  connectLatencies.sort((a, b) => a - b);
  broadcastLatencies.sort((a, b) => a - b);

  const report = {
    totalClients,
    totalRooms,
    opened,
    errors,
    errorRate: Number(((errors / Math.max(1, totalClients + messagesSent)) * 100).toFixed(2)),
    messagesSent,
    messagesReceived,
    connectMs: {
      p50: percentile(connectLatencies, 0.5),
      p95: percentile(connectLatencies, 0.95),
      p99: percentile(connectLatencies, 0.99),
    },
    broadcastMs: {
      p50: percentile(broadcastLatencies, 0.5),
      p95: percentile(broadcastLatencies, 0.95),
      p99: percentile(broadcastLatencies, 0.99),
    },
    elapsedMs: Math.round(performance.now() - startAll),
  };

  console.log(JSON.stringify(report, null, 2));
  if (opened === 0 || report.errorRate > 5) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("[load-test] Fatal:", err);
  process.exit(1);
});
