import crypto from "node:crypto";
import type { ClusterSyncBus, ControlEvent } from "./room-manager.js";

const INSTANCE_ID_BYTES = 16;
const CONTROL_CHANNEL = "vc:control";

export interface RedisClientLike {
  publish(channel: string, message: Buffer | string): Promise<number>;
  subscribe(...channels: string[]): Promise<unknown>;
  unsubscribe(...channels: string[]): Promise<unknown>;
  on(event: "messageBuffer", listener: (channel: Buffer, message: Buffer) => void): unknown;
  ping(): Promise<string>;
  quit(): Promise<unknown>;
}

/**
 * Redis Pub/Sub horizontal sync fanout & live revocation control bus.
 * - Channels: `vc:room:<roomId>:u` (Yjs updates), `vc:room:<roomId>:a` (awareness), `vc:control`.
 * - Prepends a 16-byte random `instanceId` to room messages for echo suppression.
 * - Dynamically imports `ioredis` in `fromUrl()` so M1 disk mode needs no Redis dependency.
 */
export class RedisPubSubAdapter implements ClusterSyncBus {
  private readonly pub: RedisClientLike;
  private readonly sub: RedisClientLike;
  private readonly instanceId: Buffer;
  private readonly subscribedRooms = new Set<string>();
  private readonly updateHandlers = new Set<(roomId: string, payload: Uint8Array) => void>();
  private readonly awarenessHandlers = new Set<(roomId: string, payload: Uint8Array) => void>();
  private readonly controlHandlers = new Set<(event: ControlEvent) => void>();
  private initialized = false;

  constructor(pub: RedisClientLike, sub: RedisClientLike, instanceId?: Buffer) {
    this.pub = pub;
    this.sub = sub;
    this.instanceId = instanceId && instanceId.length === INSTANCE_ID_BYTES
      ? Buffer.from(instanceId)
      : crypto.randomBytes(INSTANCE_ID_BYTES);

    this.sub.on("messageBuffer", (channelBuf: Buffer, messageBuf: Buffer) => {
      this.handleMessage(channelBuf.toString("utf8"), messageBuf);
    });
  }

  public static async fromUrl(redisUrl: string): Promise<RedisPubSubAdapter> {
    const modName = "ioredis";
    const mod = (await import(modName)) as {
      default?: new (url: string, opts?: Record<string, unknown>) => RedisClientLike;
      Redis?: new (url: string, opts?: Record<string, unknown>) => RedisClientLike;
    };
    const RedisCtor = mod.Redis ?? mod.default;
    if (!RedisCtor) {
      throw new Error("Failed to load ioredis constructor");
    }
    const pub = new RedisCtor(redisUrl, { lazyConnect: false, maxRetriesPerRequest: 3 });
    const sub = new RedisCtor(redisUrl, { lazyConnect: false, maxRetriesPerRequest: 3 });
    const adapter = new RedisPubSubAdapter(pub, sub);
    await adapter.init();
    return adapter;
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    await this.sub.subscribe(CONTROL_CHANNEL);
  }

  public getInstanceIdHex(): string {
    return this.instanceId.toString("hex");
  }

  private wrapEnvelope(payload: Uint8Array): Buffer {
    const buf = Buffer.allocUnsafe(INSTANCE_ID_BYTES + payload.byteLength);
    this.instanceId.copy(buf, 0);
    buf.set(payload, INSTANCE_ID_BYTES);
    return buf;
  }

  private unwrapEnvelope(message: Buffer): Uint8Array | null {
    if (message.byteLength <= INSTANCE_ID_BYTES) return null;
    if (message.subarray(0, INSTANCE_ID_BYTES).equals(this.instanceId)) {
      return null; // Echo suppression
    }
    return new Uint8Array(
      message.buffer,
      message.byteOffset + INSTANCE_ID_BYTES,
      message.byteLength - INSTANCE_ID_BYTES
    );
  }

  private handleMessage(channel: string, message: Buffer): void {
    if (channel === CONTROL_CHANNEL) {
      try {
        const parsed = JSON.parse(message.toString("utf8")) as { event?: ControlEvent } | ControlEvent;
        const event: ControlEvent | undefined = "event" in parsed && parsed.event ? parsed.event : (parsed as ControlEvent);
        if (
          event &&
          ((event.type === "revoke_share" && typeof event.shareId === "string") ||
            (event.type === "revoke_user" && typeof event.userId === "string"))
        ) {
          for (const handler of this.controlHandlers) {
            handler(event);
          }
        }
      } catch {
        // Ignore malformed control payloads
      }
      return;
    }

    if (!channel.startsWith("vc:room:")) return;
    const isUpdate = channel.endsWith(":u");
    const isAwareness = channel.endsWith(":a");
    if (!isUpdate && !isAwareness) return;

    const encodedRoomId = channel.slice("vc:room:".length, channel.length - 2);
    let roomId: string;
    try {
      roomId = decodeURIComponent(encodedRoomId);
    } catch {
      return;
    }

    const payload = this.unwrapEnvelope(message);
    if (!payload) return;

    if (isUpdate) {
      for (const handler of this.updateHandlers) {
        handler(roomId, payload);
      }
    } else if (isAwareness) {
      for (const handler of this.awarenessHandlers) {
        handler(roomId, payload);
      }
    }
  }

  private updateChannel(roomId: string): string {
    return `vc:room:${encodeURIComponent(roomId)}:u`;
  }

  private awarenessChannel(roomId: string): string {
    return `vc:room:${encodeURIComponent(roomId)}:a`;
  }

  public onRemoteUpdate(handler: (roomId: string, payload: Uint8Array) => void): () => void {
    this.updateHandlers.add(handler);
    return () => {
      this.updateHandlers.delete(handler);
    };
  }

  public onRemoteAwareness(handler: (roomId: string, payload: Uint8Array) => void): () => void {
    this.awarenessHandlers.add(handler);
    return () => {
      this.awarenessHandlers.delete(handler);
    };
  }

  public onControl(handler: (event: ControlEvent) => void): () => void {
    this.controlHandlers.add(handler);
    return () => {
      this.controlHandlers.delete(handler);
    };
  }

  public async publishUpdate(roomId: string, payload: Uint8Array): Promise<void> {
    if (payload.byteLength === 0) return;
    await this.pub.publish(this.updateChannel(roomId), this.wrapEnvelope(payload));
  }

  public async publishAwareness(roomId: string, payload: Uint8Array): Promise<void> {
    if (payload.byteLength === 0) return;
    await this.pub.publish(this.awarenessChannel(roomId), this.wrapEnvelope(payload));
  }

  public async publishControl(event: ControlEvent): Promise<void> {
    const serialized = JSON.stringify({
      instanceId: this.getInstanceIdHex(),
      event,
    });
    await this.pub.publish(CONTROL_CHANNEL, serialized);
  }

  public async subscribeRoom(roomId: string): Promise<void> {
    if (this.subscribedRooms.has(roomId)) return;
    this.subscribedRooms.add(roomId);
    await this.init();
    await this.sub.subscribe(this.updateChannel(roomId), this.awarenessChannel(roomId));
  }

  public async unsubscribeRoom(roomId: string): Promise<void> {
    if (!this.subscribedRooms.delete(roomId)) return;
    await this.sub.unsubscribe(this.updateChannel(roomId), this.awarenessChannel(roomId));
  }

  public async healthCheck(): Promise<boolean> {
    try {
      const res = await this.pub.ping();
      return String(res).toUpperCase() === "PONG";
    } catch {
      return false;
    }
  }

  public async close(): Promise<void> {
    const channels: string[] = [CONTROL_CHANNEL];
    for (const roomId of this.subscribedRooms) {
      channels.push(this.updateChannel(roomId), this.awarenessChannel(roomId));
    }
    this.subscribedRooms.clear();
    await this.sub.unsubscribe(...channels).catch(() => undefined);
    await Promise.all([
      this.pub.quit().catch(() => undefined),
      this.sub.quit().catch(() => undefined),
    ]);
  }
}
