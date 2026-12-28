/**
 * Sliding-window rate limiter with bounded in-memory storage and optional
 * Redis backend (`REDIS_URL`).
 *
 * Zero external npm dependencies: uses an in-memory sliding-window `Map` by
 * default, supports HTTP Redis REST (`https://` / `http://`) when `REDIS_URL`
 * points to an Upstash-compatible endpoint (with `REDIS_TOKEN` /
 * `UPSTASH_REDIS_REST_TOKEN`), and supports minimal RESP2 TCP/TLS (`redis://` /
 * `rediss://`) via Node built-ins (`node:net` / `node:tls`). Falls back to the
 * in-memory limiter if Redis is unavailable so transient outages do not crash
 * API handlers.
 */

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

export interface RateLimitOptions {
  /** Override current timestamp in epoch ms (primarily for deterministic tests). */
  nowMs?: number;
  /** Override Redis URL instead of reading `process.env.REDIS_URL`. */
  redisUrl?: string;
}

const MAX_MEMORY_KEYS = 10_000;
const MEMORY_SWEEP_INTERVAL = 256;
const REDIS_TIMEOUT_MS = 1_500;

const memoryBuckets = new Map<string, number[]>();
let opsSinceSweep = 0;

/**
 * Clears all in-memory rate-limit state (useful in unit tests).
 */
export function resetRateLimitStore(): void {
  memoryBuckets.clear();
  opsSinceSweep = 0;
}

function pruneMemoryBuckets(nowMs: number, maxWindowMs: number): void {
  const cutoff = nowMs - maxWindowMs;
  for (const [k, timestamps] of memoryBuckets) {
    const active = timestamps.filter((t) => t > cutoff);
    if (active.length === 0) {
      memoryBuckets.delete(k);
    } else if (active.length !== timestamps.length) {
      memoryBuckets.set(k, active);
    }
  }

  // Hard cap to prevent unbounded memory growth under random-key flooding.
  while (memoryBuckets.size >= MAX_MEMORY_KEYS) {
    const oldestKey = memoryBuckets.keys().next().value;
    if (oldestKey === undefined) break;
    memoryBuckets.delete(oldestKey);
  }
}

function checkInMemory(
  key: string,
  limit: number,
  windowMs: number,
  nowMs: number
): RateLimitResult {
  opsSinceSweep += 1;
  if (opsSinceSweep >= MEMORY_SWEEP_INTERVAL || memoryBuckets.size >= MAX_MEMORY_KEYS) {
    opsSinceSweep = 0;
    pruneMemoryBuckets(nowMs, windowMs);
  }

  const cutoff = nowMs - windowMs;
  const existing = memoryBuckets.get(key);
  const active = existing ? existing.filter((t) => t > cutoff) : [];

  if (active.length >= limit) {
    memoryBuckets.set(key, active);
    const oldest = active[0] ?? nowMs;
    return {
      allowed: false,
      remaining: 0,
      resetAt: oldest + windowMs,
    };
  }

  active.push(nowMs);
  // Refresh insertion order for rough LRU eviction under memory pressure.
  memoryBuckets.delete(key);
  memoryBuckets.set(key, active);

  const oldest = active[0] ?? nowMs;
  return {
    allowed: true,
    remaining: Math.max(0, limit - active.length),
    resetAt: oldest + windowMs,
  };
}

function encodeRespCommand(args: readonly string[]): string {
  let out = `*${args.length}\r\n`;
  for (const arg of args) {
    const byteLen = Buffer.byteLength(arg, "utf8");
    out += `$${byteLen}\r\n${arg}\r\n`;
  }
  return out;
}

function parseRespReplies(raw: string): Array<string | number | null | unknown[]> {
  const replies: Array<string | number | null | unknown[]> = [];
  let cursor = 0;

  const readLine = (): string | null => {
    const idx = raw.indexOf("\r\n", cursor);
    if (idx === -1) return null;
    const line = raw.slice(cursor, idx);
    cursor = idx + 2;
    return line;
  };

  const readValue = (): string | number | null | unknown[] | undefined => {
    if (cursor >= raw.length) return undefined;
    const prefix = raw[cursor];
    cursor += 1;

    if (prefix === "+") return readLine() ?? undefined;
    if (prefix === "-") {
      readLine();
      return null;
    }
    if (prefix === ":") {
      const line = readLine();
      return line === null ? undefined : Number(line);
    }
    if (prefix === "$") {
      const lenLine = readLine();
      if (lenLine === null) return undefined;
      const len = Number(lenLine);
      if (len < 0) return null;
      const buf = Buffer.from(raw.slice(cursor), "utf8");
      if (buf.byteLength < len + 2) return undefined;
      const val = buf.subarray(0, len).toString("utf8");
      cursor += val.length + 2;
      return val;
    }
    if (prefix === "*") {
      const countLine = readLine();
      if (countLine === null) return undefined;
      const count = Number(countLine);
      if (count < 0) return null;
      const arr: unknown[] = [];
      for (let i = 0; i < count; i++) {
        const item = readValue();
        if (item === undefined) return undefined;
        arr.push(item);
      }
      return arr;
    }
    return undefined;
  };

  while (cursor < raw.length) {
    const parsed = readValue();
    if (parsed === undefined) break;
    replies.push(parsed);
  }
  return replies;
}

async function checkRedisRest(
  redisUrl: string,
  key: string,
  limit: number,
  windowMs: number,
  nowMs: number
): Promise<RateLimitResult | null> {
  const token =
    process.env.REDIS_TOKEN?.trim() ||
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
    "";
  if (!token) return null;

  const redisKey = `vc:rl:${key}`;
  const cutoff = nowMs - windowMs;
  const member = `${nowMs}-${Math.random().toString(36).slice(2, 10)}`;
  const pipelineUrl = `${redisUrl.replace(/\/+$/, "")}/pipeline`;

  const res = await fetch(pipelineUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([
      ["ZREMRANGEBYSCORE", redisKey, "-inf", String(cutoff)],
      ["ZCARD", redisKey],
      ["ZRANGE", redisKey, "0", "0", "WITHSCORES"],
    ]),
    signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as Array<{ result?: unknown }>;
  const count = Number(data?.[1]?.result ?? 0);
  const thirdResult = data?.[2]?.result;
  const oldestArr = Array.isArray(thirdResult) ? thirdResult : [];
  const oldestTs = Number(oldestArr[1] ?? nowMs);

  if (!Number.isFinite(count)) return null;
  if (count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: (Number.isFinite(oldestTs) ? oldestTs : nowMs) + windowMs,
    };
  }

  const addRes = await fetch(pipelineUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([
      ["ZADD", redisKey, String(nowMs), member],
      ["PEXPIRE", redisKey, String(windowMs)],
    ]),
    signal: AbortSignal.timeout(REDIS_TIMEOUT_MS),
  });

  if (!addRes.ok) return null;
  return {
    allowed: true,
    remaining: Math.max(0, limit - (count + 1)),
    resetAt: (count === 0 ? nowMs : Number.isFinite(oldestTs) ? oldestTs : nowMs) + windowMs,
  };
}

async function checkRedisResp(
  redisUrl: string,
  key: string,
  limit: number,
  windowMs: number,
  nowMs: number
): Promise<RateLimitResult | null> {
  const parsed = new URL(redisUrl);
  const useTls = parsed.protocol === "rediss:";
  const host = parsed.hostname;
  const port = parsed.port ? Number(parsed.port) : useTls ? 6380 : 6379;
  const password = decodeURIComponent(parsed.password || "");
  const username = decodeURIComponent(parsed.username || "");
  const dbIndex =
    parsed.pathname && parsed.pathname.length > 1
      ? Number(parsed.pathname.slice(1))
      : 0;

  const netModule = useTls ? await import("node:tls") : await import("node:net");

  const redisKey = `vc:rl:${key}`;
  const cutoff = nowMs - windowMs;
  const member = `${nowMs}-${Math.random().toString(36).slice(2, 10)}`;

  const preCommands: string[][] = [];
  if (password) {
    preCommands.push(username ? ["AUTH", username, password] : ["AUTH", password]);
  }
  if (Number.isInteger(dbIndex) && dbIndex > 0) {
    preCommands.push(["SELECT", String(dbIndex)]);
  }

  const queryCommands: string[][] = [
    ["ZREMRANGEBYSCORE", redisKey, "-inf", String(cutoff)],
    ["ZCARD", redisKey],
    ["ZRANGE", redisKey, "0", "0", "WITHSCORES"],
  ];

  const writeCommands: string[][] = [
    ["ZADD", redisKey, String(nowMs), member],
    ["PEXPIRE", redisKey, String(windowMs)],
  ];

  return new Promise<RateLimitResult | null>((resolve) => {
    let settled = false;
    const finish = (socket: { destroy: () => void } | null, value: RateLimitResult | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket?.destroy();
      } catch {
        // Ignore teardown errors
      }
      resolve(value);
    };

    const socket = useTls
      ? (netModule as typeof import("node:tls")).connect({ host, port, servername: host })
      : (netModule as typeof import("node:net")).connect({ host, port });

    const timer = setTimeout(() => finish(socket, null), REDIS_TIMEOUT_MS);

    let buffer = "";
    let phase: "query" | "write" = "query";
    let pendingResult: RateLimitResult | null = null;
    const expectedQueryReplies = preCommands.length + queryCommands.length;

    socket.on("error", () => finish(socket, null));
    socket.on("connect", () => {
      const payload = [...preCommands, ...queryCommands].map(encodeRespCommand).join("");
      socket.write(payload);
    });
    socket.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      const replies = parseRespReplies(buffer);

      if (phase === "query") {
        if (replies.length < expectedQueryReplies) return;
        const countReply = replies[preCommands.length + 1];
        const oldestReply = replies[preCommands.length + 2];
        const count = typeof countReply === "number" ? countReply : Number(countReply ?? 0);
        if (!Number.isFinite(count)) {
          finish(socket, null);
          return;
        }
        const oldestTs =
          Array.isArray(oldestReply) && oldestReply.length >= 2
            ? Number(oldestReply[1])
            : nowMs;
        const resolvedOldest = Number.isFinite(oldestTs) ? oldestTs : nowMs;

        if (count >= limit) {
          finish(socket, {
            allowed: false,
            remaining: 0,
            resetAt: resolvedOldest + windowMs,
          });
          return;
        }

        pendingResult = {
          allowed: true,
          remaining: Math.max(0, limit - (count + 1)),
          resetAt: (count === 0 ? nowMs : resolvedOldest) + windowMs,
        };
        phase = "write";
        buffer = "";
        socket.write(writeCommands.map(encodeRespCommand).join(""));
        return;
      }

      if (replies.length >= writeCommands.length) {
        finish(socket, pendingResult);
      }
    });
  });
}

/**
 * Checks and consumes one sliding-window rate-limit token for `key`.
 *
 * @param key Logical bucket identifier (e.g. `"ai:<userId>"`).
 * @param limit Maximum allowed requests inside `windowMs`.
 * @param windowMs Sliding window duration in milliseconds.
 */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  options: RateLimitOptions = {}
): Promise<RateLimitResult> {
  const safeLimit = Math.max(1, Math.floor(limit));
  const safeWindowMs = Math.max(1, Math.floor(windowMs));
  const nowMs = options.nowMs ?? Date.now();
  const safeKey = String(key || "anonymous").slice(0, 256);

  const redisUrl = (options.redisUrl ?? process.env.REDIS_URL ?? "").trim();
  if (redisUrl) {
    try {
      if (redisUrl.startsWith("https://") || redisUrl.startsWith("http://")) {
        const restResult = await checkRedisRest(redisUrl, safeKey, safeLimit, safeWindowMs, nowMs);
        if (restResult) return restResult;
      } else if (redisUrl.startsWith("redis://") || redisUrl.startsWith("rediss://")) {
        const respResult = await checkRedisResp(redisUrl, safeKey, safeLimit, safeWindowMs, nowMs);
        if (respResult) return respResult;
      }
    } catch {
      // Fall back to in-memory sliding window when Redis is unreachable.
    }
  }

  return checkInMemory(safeKey, safeLimit, safeWindowMs, nowMs);
}
