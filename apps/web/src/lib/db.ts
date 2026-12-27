import { createDbPool, type DbClient, type DrizzleDb } from "@velocanvas/db";

export type { DbClient, DrizzleDb };

let cachedClient: DbClient | null = null;
let cachedUrl: string | null = null;

/**
 * Lazily initializes and caches the shared `@velocanvas/db` pool for route handlers.
 * Never throws during module evaluation or static Next.js builds when DATABASE_URL is absent.
 */
export function getDbClient(): DbClient {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required for database-backed API routes");
  }
  if (cachedClient && cachedUrl === databaseUrl) {
    return cachedClient;
  }
  cachedClient = createDbPool(databaseUrl, {
    applicationName: "velocanvas-web",
  });
  cachedUrl = databaseUrl;
  return cachedClient;
}

/**
 * Returns the cached Drizzle client if DATABASE_URL is configured, otherwise null.
 */
export function getDbClientOrNull(): DbClient | null {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) return null;
  return getDbClient();
}

export type ControlRevocationEvent =
  | { type: "revoke_share"; shareId: string }
  | { type: "revoke_user"; userId: string };

interface RedisPublisherLike {
  publish(channel: string, message: string): Promise<number>;
  quit(): Promise<unknown>;
}

const CONTROL_CHANNEL = "vc:control";

/**
 * Publishes a live revocation event to `sync-server` replicas via Redis Pub/Sub
 * (`vc:control`) when `REDIS_URL` is configured, falling back to an authenticated
 * internal HTTP hook when `SYNC_SERVER_INTERNAL_URL` is configured.
 */
export async function publishControlEvent(
  event: ControlRevocationEvent
): Promise<{ delivered: boolean; channel: "redis" | "http" | "none" }> {
  const redisUrl = process.env.REDIS_URL?.trim();
  if (redisUrl) {
    let client: RedisPublisherLike | null = null;
    try {
      const moduleName = "ioredis";
      const mod = (await import(/* webpackIgnore: true */ moduleName)) as {
        default?: new (url: string, opts?: Record<string, unknown>) => RedisPublisherLike;
        Redis?: new (url: string, opts?: Record<string, unknown>) => RedisPublisherLike;
      };
      const RedisCtor = mod.Redis ?? mod.default;
      if (RedisCtor) {
        client = new RedisCtor(redisUrl, {
          lazyConnect: false,
          maxRetriesPerRequest: 2,
          connectTimeout: 3_000,
        });
        await client.publish(
          CONTROL_CHANNEL,
          JSON.stringify({
            source: "web-api",
            event,
          })
        );
        return { delivered: true, channel: "redis" };
      }
    } catch {
      // Fall through to optional HTTP hook
    } finally {
      if (client) {
        await client.quit().catch(() => undefined);
      }
    }
  }

  const internalUrl = process.env.SYNC_SERVER_INTERNAL_URL?.trim();
  const secret =
    process.env.SYNC_SERVER_SECRET?.trim() || process.env.TICKET_SECRET?.trim();
  if (internalUrl && secret) {
    try {
      const endpoint = new URL("/internal/control", internalUrl);
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify(event),
        signal: AbortSignal.timeout(5_000),
      });
      if (res.ok) {
        return { delivered: true, channel: "http" };
      }
    } catch {
      return { delivered: false, channel: "none" };
    }
  }

  return { delivered: false, channel: "none" };
}

/**
 * Generates a URL-safe slug from a display name.
 */
export function slugify(input: string, fallback = "workspace"): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return cleaned || fallback;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}
