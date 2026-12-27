import { performance } from "node:perf_hooks";
import * as Y from "yjs";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import { decodeFrame, encodeFrame, MessageType, type BoardRole, type StorageAdapter } from "@velocanvas/sync";
import type { WebSocket } from "ws";
import type { SyncMetrics } from "./metrics.js";

export const SIGNAL_MESSAGE_TYPE = 8 as MessageType;
export const MAX_SIGNAL_PAYLOAD_BYTES = 64 * 1024;
export const DEFAULT_IDLE_EVICT_MS = 60_000;
export const DEFAULT_HEARTBEAT_INTERVAL_MS = 25_000;
export const DEFAULT_MAX_MSGS_PER_SEC = 180;
export const DEFAULT_MAX_BYTES_PER_SEC = 4 * 1024 * 1024;
export const DEFAULT_SAVE_DEBOUNCE_MS = 1_000;
export const CLOSE_POLICY_VIOLATION = 1008;
export const CLOSE_ACCESS_REVOKED = 4403;

const VALID_SIGNAL_KINDS = new Set(["join", "leave", "offer", "answer", "ice"]);

export type ControlEvent =
  | { type: "revoke_share"; shareId: string }
  | { type: "revoke_user"; userId: string };

export interface ClusterSyncBus {
  publishUpdate(roomId: string, payload: Uint8Array): Promise<void>;
  publishAwareness(roomId: string, payload: Uint8Array): Promise<void>;
  publishControl(event: ControlEvent): Promise<void>;
  subscribeRoom(roomId: string): Promise<void>;
  unsubscribeRoom(roomId: string): Promise<void>;
  onRemoteUpdate?(handler: (roomId: string, payload: Uint8Array) => void): () => void;
  onRemoteAwareness?(handler: (roomId: string, payload: Uint8Array) => void): () => void;
  onControl?(handler: (event: ControlEvent) => void): () => void;
  healthCheck(): Promise<boolean>;
  close(): Promise<void>;
}

export interface ConnectionOptions {
  role?: BoardRole;
  readOnly?: boolean;
  userId?: string;
  shareId?: string;
  peerId?: string;
}

export interface RoomManagerOptions {
  idleEvictMs?: number;
  heartbeatIntervalMs?: number;
  maxMsgsPerSec?: number;
  maxBytesPerSec?: number;
  saveDebounceMs?: number;
  clusterBus?: ClusterSyncBus;
  metrics?: SyncMetrics;
}

interface ClientMeta {
  awarenessIds: Set<number>;
  role: BoardRole;
  alive: boolean;
  userId?: string;
  shareId?: string;
  peerId?: string;
  writeViolationWindowStart: number;
  writeViolations: number;
}

interface RoomInstance {
  roomId: string;
  doc: Y.Doc;
  awareness: Awareness;
  clients: Map<WebSocket, ClientMeta>;
  saveTimer: ReturnType<typeof setTimeout> | null;
  evictTimer: ReturnType<typeof setTimeout> | null;
  lastEmptyAt: number | null;
  destroyed: boolean;
}

interface SignalEnvelope {
  fromId: string;
  toId: string;
  kind: string;
  data?: unknown;
}

function safeSend(ws: WebSocket, frame: Uint8Array): void {
  if (ws.readyState !== 1) return;
  try {
    ws.send(frame, (err) => {
      if (err) {
        ws.terminate();
      }
    });
  } catch {
    ws.terminate();
  }
}

export class RoomManager {
  private readonly rooms = new Map<string, RoomInstance>();
  private readonly loadingRooms = new Map<string, Promise<RoomInstance>>();
  private readonly flushingRooms = new Map<string, Promise<void>>();
  private readonly persistence: StorageAdapter;
  private readonly idleEvictMs: number;
  private readonly heartbeatIntervalMs: number;
  private readonly maxMsgsPerSec: number;
  private readonly maxBytesPerSec: number;
  private readonly saveDebounceMs: number;
  private readonly clusterBus?: ClusterSyncBus;
  private readonly metrics?: SyncMetrics;
  private readonly clusterUnsubscribers: Array<() => void> = [];
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  constructor(persistence: StorageAdapter, options: RoomManagerOptions = {}) {
    this.persistence = persistence;
    this.idleEvictMs = Math.max(0, options.idleEvictMs ?? DEFAULT_IDLE_EVICT_MS);
    this.heartbeatIntervalMs = Math.max(50, options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS);
    this.maxMsgsPerSec = Math.max(1, options.maxMsgsPerSec ?? DEFAULT_MAX_MSGS_PER_SEC);
    this.maxBytesPerSec = Math.max(1024, options.maxBytesPerSec ?? DEFAULT_MAX_BYTES_PER_SEC);
    this.saveDebounceMs = Math.max(10, options.saveDebounceMs ?? DEFAULT_SAVE_DEBOUNCE_MS);
    this.clusterBus = options.clusterBus;
    this.metrics = options.metrics;

    if (this.clusterBus) {
      if (this.clusterBus.onRemoteUpdate) {
        this.clusterUnsubscribers.push(
          this.clusterBus.onRemoteUpdate((roomId, payload) => {
            this.handleRemoteUpdate(roomId, payload);
          })
        );
      }
      if (this.clusterBus.onRemoteAwareness) {
        this.clusterUnsubscribers.push(
          this.clusterBus.onRemoteAwareness((roomId, payload) => {
            this.handleRemoteAwareness(roomId, payload);
          })
        );
      }
      if (this.clusterBus.onControl) {
        this.clusterUnsubscribers.push(
          this.clusterBus.onControl((event) => {
            this.handleControlEvent(event);
          })
        );
      }
    }

    this.startHeartbeat();
  }

  private startHeartbeat(): void {
    this.heartbeatTimer = setInterval(() => {
      for (const room of this.rooms.values()) {
        for (const [ws, meta] of room.clients.entries()) {
          if (ws.readyState !== 1) {
            continue;
          }
          if (!meta.alive) {
            ws.terminate();
            continue;
          }
          meta.alive = false;
          try {
            ws.ping();
          } catch {
            ws.terminate();
          }
        }
      }
    }, this.heartbeatIntervalMs);
    this.heartbeatTimer.unref?.();
  }

  public getStats(): { activeRooms: number; activeConnections: number } {
    let activeConnections = 0;
    for (const room of this.rooms.values()) {
      activeConnections += room.clients.size;
    }
    return { activeRooms: this.rooms.size, activeConnections };
  }

  public getRoomDoc(roomId: string): Y.Doc | undefined {
    return this.rooms.get(roomId)?.doc;
  }

  private updateMetricsGauges(): void {
    if (!this.metrics) return;
    const stats = this.getStats();
    this.metrics.setActiveRooms(stats.activeRooms);
    this.metrics.setActiveConnections(stats.activeConnections);
  }

  private async getOrCreateRoom(roomId: string): Promise<RoomInstance> {
    const existing = this.rooms.get(roomId);
    if (existing && !existing.destroyed) {
      return existing;
    }

    const inFlightLoad = this.loadingRooms.get(roomId);
    if (inFlightLoad) {
      return inFlightLoad;
    }

    const loadPromise = (async (): Promise<RoomInstance> => {
      // Wait for any in-flight eviction flush to complete before loading from storage
      const pendingFlush = this.flushingRooms.get(roomId);
      if (pendingFlush) {
        await pendingFlush.catch(() => undefined);
      }

      const again = this.rooms.get(roomId);
      if (again && !again.destroyed) {
        return again;
      }

      const doc = new Y.Doc();
      const saved = await this.persistence.loadRoom(roomId);
      if (saved && saved.byteLength > 0) {
        Y.applyUpdate(doc, saved, "storage");
      }

      const awareness = new Awareness(doc);
      const room: RoomInstance = {
        roomId,
        doc,
        awareness,
        clients: new Map(),
        saveTimer: null,
        evictTimer: null,
        lastEmptyAt: Date.now(),
        destroyed: false,
      };

      doc.on("update", (update: Uint8Array, origin: unknown) => {
        if (origin === "storage" || origin === "disk" || room.destroyed) return;
        const frame = encodeFrame(MessageType.SyncUpdate, update);
        for (const client of room.clients.keys()) {
          if (client !== origin) {
            safeSend(client, frame);
          }
        }
        // Updates coming from Redis/cluster are already persisted by the originating replica
        if (origin !== "cluster") {
          if (this.persistence.appendUpdate) {
            void this.persistence.appendUpdate(room.roomId, update).catch((err) => {
              console.error(`[velocanvas-sync] Failed appending update for room ${room.roomId}:`, err);
            });
          }
          const selfCompacting = Boolean((this.persistence as { selfCompacting?: boolean }).selfCompacting);
          if (!this.persistence.appendUpdate || !selfCompacting) {
            this.scheduleSave(room);
          }
          if (this.clusterBus) {
            void this.clusterBus.publishUpdate(room.roomId, update).catch((err) => {
              console.error(`[velocanvas-sync] Cluster publishUpdate failed for room ${room.roomId}:`, err);
            });
          }
        }
      });

      awareness.on(
        "update",
        ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
          if (room.destroyed) return;
          const changed = added.concat(updated, removed);
          if (origin && typeof origin === "object" && room.clients.has(origin as WebSocket)) {
            const meta = room.clients.get(origin as WebSocket)!;
            for (const id of added) meta.awarenessIds.add(id);
            for (const id of removed) meta.awarenessIds.delete(id);
          }
          if (changed.length === 0) return;
          const encoded = encodeAwarenessUpdate(awareness, changed);
          const frame = encodeFrame(MessageType.Awareness, encoded);
          for (const client of room.clients.keys()) {
            if (client !== origin) {
              safeSend(client, frame);
            }
          }
          if (origin !== "cluster" && this.clusterBus) {
            void this.clusterBus.publishAwareness(room.roomId, encoded).catch((err) => {
              console.error(`[velocanvas-sync] Cluster publishAwareness failed for room ${room.roomId}:`, err);
            });
          }
        }
      );

      this.rooms.set(roomId, room);
      this.updateMetricsGauges();

      if (this.clusterBus) {
        await this.clusterBus.subscribeRoom(roomId).catch((err) => {
          console.error(`[velocanvas-sync] Cluster subscribeRoom failed for room ${roomId}:`, err);
        });
      }

      return room;
    })();

    this.loadingRooms.set(roomId, loadPromise);
    try {
      return await loadPromise;
    } finally {
      if (this.loadingRooms.get(roomId) === loadPromise) {
        this.loadingRooms.delete(roomId);
      }
    }
  }

  private scheduleSave(room: RoomInstance): void {
    if (room.saveTimer || room.destroyed) return;
    room.saveTimer = setTimeout(() => {
      room.saveTimer = null;
      if (room.destroyed) return;
      const state = Y.encodeStateAsUpdate(room.doc);
      void this.persistence.saveRoom(room.roomId, state).catch((err) => {
        console.error(`[velocanvas-sync] Failed saving room ${room.roomId}:`, err);
      });
    }, this.saveDebounceMs);
    room.saveTimer.unref?.();
  }

  private clearEvictTimer(room: RoomInstance): void {
    if (room.evictTimer) {
      clearTimeout(room.evictTimer);
      room.evictTimer = null;
    }
  }

  private scheduleEviction(room: RoomInstance): void {
    this.clearEvictTimer(room);
    if (room.destroyed || room.clients.size > 0) return;

    room.lastEmptyAt = Date.now();
    const timer = setTimeout(() => {
      room.evictTimer = null;
      if (room.destroyed || room.clients.size > 0) return;
      if (room.lastEmptyAt === null || Date.now() - room.lastEmptyAt < this.idleEvictMs) {
        this.scheduleEviction(room);
        return;
      }
      void this.evictRoom(room);
    }, this.idleEvictMs);
    timer.unref?.();
    room.evictTimer = timer;
  }

  private async evictRoom(room: RoomInstance): Promise<void> {
    if (room.destroyed || room.clients.size > 0) return;
    room.destroyed = true;
    this.clearEvictTimer(room);
    if (room.saveTimer) {
      clearTimeout(room.saveTimer);
      room.saveTimer = null;
    }

    const state = Y.encodeStateAsUpdate(room.doc);
    this.rooms.delete(room.roomId);
    this.updateMetricsGauges();

    const flushPromise = (async () => {
      try {
        await this.persistence.saveRoom(room.roomId, state);
      } catch (err) {
        console.error(`[velocanvas-sync] Failed flushing evicted room ${room.roomId}:`, err);
      }
      if (this.clusterBus) {
        await this.clusterBus.unsubscribeRoom(room.roomId).catch((err) => {
          console.error(`[velocanvas-sync] Cluster unsubscribeRoom failed for room ${room.roomId}:`, err);
        });
      }
      room.awareness.destroy();
      room.doc.destroy();
    })();

    this.flushingRooms.set(room.roomId, flushPromise);
    try {
      await flushPromise;
    } finally {
      if (this.flushingRooms.get(room.roomId) === flushPromise) {
        this.flushingRooms.delete(room.roomId);
      }
    }
  }

  public handleRemoteUpdate(roomId: string, payload: Uint8Array): void {
    const room = this.rooms.get(roomId);
    if (!room || room.destroyed || payload.byteLength === 0) return;
    try {
      Y.applyUpdate(room.doc, payload, "cluster");
    } catch (err) {
      console.warn(`[velocanvas-sync] Failed applying remote cluster update in room ${roomId}:`, err);
    }
  }

  public handleRemoteAwareness(roomId: string, payload: Uint8Array): void {
    const room = this.rooms.get(roomId);
    if (!room || room.destroyed || payload.byteLength === 0) return;
    try {
      applyAwarenessUpdate(room.awareness, payload, "cluster");
    } catch (err) {
      console.warn(`[velocanvas-sync] Failed applying remote awareness in room ${roomId}:`, err);
    }
  }

  public handleControlEvent(event: ControlEvent): number {
    if (event.type === "revoke_share") {
      return this.disconnectByShareId(event.shareId);
    }
    if (event.type === "revoke_user") {
      return this.disconnectByUserId(event.userId);
    }
    return 0;
  }

  public disconnectByShareId(shareId: string): number {
    if (!shareId) return 0;
    let closed = 0;
    for (const room of this.rooms.values()) {
      for (const [ws, meta] of room.clients.entries()) {
        if (meta.shareId === shareId) {
          closed += 1;
          try {
            ws.close(CLOSE_ACCESS_REVOKED, "access_revoked");
          } catch {
            ws.terminate();
          }
        }
      }
    }
    return closed;
  }

  public disconnectByUserId(userId: string): number {
    if (!userId) return 0;
    let closed = 0;
    for (const room of this.rooms.values()) {
      for (const [ws, meta] of room.clients.entries()) {
        if (meta.userId === userId) {
          closed += 1;
          try {
            ws.close(CLOSE_ACCESS_REVOKED, "access_revoked");
          } catch {
            ws.terminate();
          }
        }
      }
    }
    return closed;
  }

  private relaySignal(room: RoomInstance, senderWs: WebSocket, senderMeta: ClientMeta, payload: Uint8Array): void {
    if (payload.byteLength === 0 || payload.byteLength > MAX_SIGNAL_PAYLOAD_BYTES) {
      return;
    }

    let envelope: SignalEnvelope;
    try {
      const parsed = JSON.parse(Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength).toString("utf8"));
      if (!parsed || typeof parsed !== "object") return;
      const obj = parsed as Partial<SignalEnvelope>;
      if (
        typeof obj.fromId !== "string" ||
        obj.fromId.length === 0 ||
        obj.fromId.length > 128 ||
        typeof obj.toId !== "string" ||
        obj.toId.length === 0 ||
        obj.toId.length > 128 ||
        typeof obj.kind !== "string" ||
        !VALID_SIGNAL_KINDS.has(obj.kind)
      ) {
        return;
      }
      envelope = { fromId: obj.fromId, toId: obj.toId, kind: obj.kind, data: obj.data };
    } catch {
      return;
    }

    // Bind sender peerId once and prevent spoofing another peer's ID in the room
    if (senderMeta.peerId && senderMeta.peerId !== envelope.fromId) {
      return;
    }
    if (!senderMeta.peerId) {
      for (const [otherWs, otherMeta] of room.clients.entries()) {
        if (otherWs !== senderWs && otherMeta.peerId === envelope.fromId) {
          return;
        }
      }
      senderMeta.peerId = envelope.fromId;
    }

    const frame = encodeFrame(SIGNAL_MESSAGE_TYPE, payload);
    for (const [clientWs, clientMeta] of room.clients.entries()) {
      if (clientWs === senderWs) continue;
      if (envelope.toId === "*" || clientMeta.peerId === envelope.toId) {
        safeSend(clientWs, frame);
      }
    }
  }

  public async handleConnection(
    roomId: string,
    ws: WebSocket,
    options: ConnectionOptions = {}
  ): Promise<void> {
    const effectiveRole: BoardRole = options.role ?? (options.readOnly ? "viewer" : "editor");
    const canWriteDoc = effectiveRole === "owner" || effectiveRole === "admin" || effectiveRole === "editor";

    const room = await this.getOrCreateRoom(roomId);
    if (ws.readyState !== 1) {
      if (room.clients.size === 0) {
        this.scheduleEviction(room);
      }
      return;
    }

    this.clearEvictTimer(room);
    room.lastEmptyAt = null;

    const meta: ClientMeta = {
      awarenessIds: new Set(),
      role: effectiveRole,
      alive: true,
      userId: options.userId,
      shareId: options.shareId,
      peerId: options.peerId,
      writeViolationWindowStart: Date.now(),
      writeViolations: 0,
    };
    room.clients.set(ws, meta);
    this.updateMetricsGauges();

    ws.on("pong", () => {
      meta.alive = true;
    });

    // Send server's state vector (SyncStep1) and existing awareness states
    safeSend(ws, encodeFrame(MessageType.SyncStep1, Y.encodeStateVector(room.doc)));
    const awarenessIds = Array.from(room.awareness.getStates().keys());
    if (awarenessIds.length > 0) {
      safeSend(ws, encodeFrame(MessageType.Awareness, encodeAwarenessUpdate(room.awareness, awarenessIds)));
    }

    let msgWindowStart = Date.now();
    let msgCountInWindow = 0;
    let byteCountInWindow = 0;

    ws.on("message", (raw: Buffer | ArrayBuffer | Buffer[]) => {
      const startedAt = this.metrics ? performance.now() : 0;
      const now = Date.now();

      const data = Array.isArray(raw)
        ? Buffer.concat(raw)
        : raw instanceof ArrayBuffer
          ? new Uint8Array(raw)
          : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);

      if (now - msgWindowStart >= 1000) {
        msgWindowStart = now;
        msgCountInWindow = 0;
        byteCountInWindow = 0;
      }
      msgCountInWindow += 1;
      byteCountInWindow += data.byteLength;

      if (msgCountInWindow > this.maxMsgsPerSec || byteCountInWindow > this.maxBytesPerSec) {
        ws.close(CLOSE_POLICY_VIOLATION, "Rate limit exceeded");
        return;
      }

      try {
        const msg = decodeFrame(data);
        switch (msg.type) {
          case MessageType.SyncStep1: {
            const diff = Y.encodeStateAsUpdate(room.doc, msg.payload);
            safeSend(ws, encodeFrame(MessageType.SyncStep2, diff));
            break;
          }
          case MessageType.SyncStep2:
          case MessageType.SyncUpdate: {
            if (!canWriteDoc) {
              if (now - meta.writeViolationWindowStart >= 1000) {
                meta.writeViolationWindowStart = now;
                meta.writeViolations = 0;
              }
              meta.writeViolations += 1;
              if (meta.writeViolations > 10) {
                ws.close(CLOSE_POLICY_VIOLATION, "Write operations forbidden for role");
              }
              break;
            }
            if (msg.payload.byteLength > 0) {
              Y.applyUpdate(room.doc, msg.payload, ws);
            }
            break;
          }
          case MessageType.Awareness: {
            if (msg.payload.byteLength > 0) {
              applyAwarenessUpdate(room.awareness, msg.payload, ws);
            }
            break;
          }
          case MessageType.Ping: {
            safeSend(ws, encodeFrame(MessageType.Pong));
            break;
          }
          case SIGNAL_MESSAGE_TYPE: {
            this.relaySignal(room, ws, meta, msg.payload);
            break;
          }
          default:
            break;
        }
      } catch (err) {
        console.warn(`[velocanvas-sync] Malformed frame in room ${roomId}:`, (err as Error).message);
      } finally {
        if (this.metrics) {
          this.metrics.observeWsFrameDuration(performance.now() - startedAt);
        }
      }
    });

    ws.on("close", () => {
      const clientMeta = room.clients.get(ws);
      room.clients.delete(ws);
      if (clientMeta && clientMeta.awarenessIds.size > 0 && !room.destroyed) {
        removeAwarenessStates(room.awareness, Array.from(clientMeta.awarenessIds), null);
      }
      this.updateMetricsGauges();

      if (room.clients.size === 0 && !room.destroyed) {
        if (room.saveTimer) {
          clearTimeout(room.saveTimer);
          room.saveTimer = null;
        }
        const state = Y.encodeStateAsUpdate(room.doc);
        void this.persistence.saveRoom(room.roomId, state).catch((err) => {
          console.error(`[velocanvas-sync] Failed saving room ${room.roomId} on empty:`, err);
        });
        this.scheduleEviction(room);
      }
    });
  }

  public async flushAll(): Promise<void> {
    const tasks: Promise<void>[] = [];
    for (const room of this.rooms.values()) {
      if (room.saveTimer) {
        clearTimeout(room.saveTimer);
        room.saveTimer = null;
      }
      this.clearEvictTimer(room);
      tasks.push(this.persistence.saveRoom(room.roomId, Y.encodeStateAsUpdate(room.doc)));
    }
    await Promise.all(tasks);
  }

  public async shutdown(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    for (const unsub of this.clusterUnsubscribers) {
      unsub();
    }
    this.clusterUnsubscribers.length = 0;

    await this.flushAll();

    for (const room of this.rooms.values()) {
      room.destroyed = true;
      this.clearEvictTimer(room);
      for (const ws of room.clients.keys()) {
        try {
          ws.close(1001, "Server shutting down");
        } catch {
          ws.terminate();
        }
      }
      room.clients.clear();
      room.awareness.destroy();
      room.doc.destroy();
    }
    this.rooms.clear();
    this.updateMetricsGauges();

    if (this.clusterBus) {
      await this.clusterBus.close().catch(() => undefined);
    }
  }
}
