import * as Y from "yjs";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import { decodeFrame, encodeFrame, MessageType } from "@velocanvas/sync";
import type { WebSocket } from "ws";
import type { RoomPersistence } from "./persistence.js";

interface RoomInstance {
  roomId: string;
  doc: Y.Doc;
  awareness: Awareness;
  clients: Map<WebSocket, Set<number>>;
  saveTimer: ReturnType<typeof setTimeout> | null;
}

export class RoomManager {
  private rooms = new Map<string, RoomInstance>();
  private persistence: RoomPersistence;

  constructor(persistence: RoomPersistence) {
    this.persistence = persistence;
  }

  public getStats(): { activeRooms: number; activeConnections: number } {
    let activeConnections = 0;
    for (const room of this.rooms.values()) {
      activeConnections += room.clients.size;
    }
    return { activeRooms: this.rooms.size, activeConnections };
  }

  private async getOrCreateRoom(roomId: string): Promise<RoomInstance> {
    const existing = this.rooms.get(roomId);
    if (existing) return existing;

    const doc = new Y.Doc();
    const saved = await this.persistence.loadRoom(roomId);
    if (saved && saved.byteLength > 0) {
      Y.applyUpdate(doc, saved, "disk");
    }

    const awareness = new Awareness(doc);
    const room: RoomInstance = {
      roomId,
      doc,
      awareness,
      clients: new Map(),
      saveTimer: null,
    };

    doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin === "disk") return;
      const frame = encodeFrame(MessageType.SyncUpdate, update);
      for (const client of room.clients.keys()) {
        if (client !== origin && client.readyState === 1) {
          client.send(frame);
        }
      }
      this.scheduleSave(room);
    });

    awareness.on(
      "update",
      ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
        const changed = added.concat(updated, removed);
        if (origin && room.clients.has(origin as WebSocket)) {
          const tracked = room.clients.get(origin as WebSocket)!;
          for (const id of added) tracked.add(id);
          for (const id of removed) tracked.delete(id);
        }
        if (changed.length === 0) return;
        const encoded = encodeAwarenessUpdate(awareness, changed);
        const frame = encodeFrame(MessageType.Awareness, encoded);
        for (const client of room.clients.keys()) {
          if (client !== origin && client.readyState === 1) {
            client.send(frame);
          }
        }
      }
    );

    this.rooms.set(roomId, room);
    return room;
  }

  private scheduleSave(room: RoomInstance): void {
    if (room.saveTimer) return;
    room.saveTimer = setTimeout(() => {
      room.saveTimer = null;
      const state = Y.encodeStateAsUpdate(room.doc);
      void this.persistence.saveRoom(room.roomId, state).catch((err) => {
        console.error(`[sync-server] Failed saving room ${room.roomId}:`, err);
      });
    }, 1000);
  }

  public async handleConnection(
    roomId: string,
    ws: WebSocket,
    options: { readOnly?: boolean } = {}
  ): Promise<void> {
    const readOnly = Boolean(options.readOnly);
    let msgWindowStart = Date.now();
    let msgCountInWindow = 0;
    const MAX_MSGS_PER_SEC = 180;
    const room = await this.getOrCreateRoom(roomId);
    room.clients.set(ws, new Set());

    // Immediately send server's state vector (SyncStep1) and current awareness states
    ws.send(encodeFrame(MessageType.SyncStep1, Y.encodeStateVector(room.doc)));
    const awarenessIds = Array.from(room.awareness.getStates().keys());
    if (awarenessIds.length > 0) {
      ws.send(encodeFrame(MessageType.Awareness, encodeAwarenessUpdate(room.awareness, awarenessIds)));
    }

    ws.on("message", (raw: Buffer | ArrayBuffer | Buffer[]) => {
      const now = Date.now();
      if (now - msgWindowStart >= 1000) {
        msgWindowStart = now;
        msgCountInWindow = 0;
      }
      msgCountInWindow += 1;
      if (msgCountInWindow > MAX_MSGS_PER_SEC) {
        return; // Sliding-window rate limit protection
      }
      const data = Array.isArray(raw)
        ? Buffer.concat(raw)
        : raw instanceof ArrayBuffer
          ? new Uint8Array(raw)
          : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);

      try {
        const msg = decodeFrame(data);
        switch (msg.type) {
          case MessageType.SyncStep1: {
            const diff = Y.encodeStateAsUpdate(room.doc, msg.payload);
            ws.send(encodeFrame(MessageType.SyncStep2, diff));
            break;
          }
          case MessageType.SyncStep2:
          case MessageType.SyncUpdate: {
            if (readOnly) break; // Enforce view-only link permissions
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
            ws.send(encodeFrame(MessageType.Pong));
            break;
          }
          default:
            break;
        }
      } catch (err) {
        console.warn(`[sync-server] Malformed frame in room ${roomId}:`, err);
      }
    });

    ws.on("close", () => {
      const clientIds = room.clients.get(ws);
      room.clients.delete(ws);
      if (clientIds && clientIds.size > 0) {
        removeAwarenessStates(room.awareness, Array.from(clientIds), null);
      }
      if (room.clients.size === 0) {
        const state = Y.encodeStateAsUpdate(room.doc);
        void this.persistence.saveRoom(room.roomId, state);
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
      tasks.push(this.persistence.saveRoom(room.roomId, Y.encodeStateAsUpdate(room.doc)));
    }
    await Promise.all(tasks);
  }
}
