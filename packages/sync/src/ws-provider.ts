import * as Y from "yjs";
import {
  Awareness,
  encodeAwarenessUpdate,
  applyAwarenessUpdate,
  removeAwarenessStates,
} from "y-protocols/awareness";
import { decodeFrame, encodeFrame, MessageType } from "./protocol.js";
import type { OfflineSessionQueue } from "./idb-store.js";
import type { PeerAwarenessState } from "./schema.js";

export type ConnectionStatus = "connecting" | "connected" | "offline" | "auth-expired";

export type SyncProviderMode = "sync" | "local-sandbox";

export interface WebSocketProviderOptions {
  wsUrl: string;
  roomId: string;
  doc: Y.Doc;
  user: { id: string; name: string; color: string };
  ticket?: string;
  getTicket?: () => Promise<string | null>;
  mode?: SyncProviderMode;
  offlineQueue?: OfflineSessionQueue;
  onStatusChange?: (status: ConnectionStatus) => void;
  onPeersChange?: (peers: PeerAwarenessState[]) => void;
  onAuthError?: (code: number, reason: string) => void;
  onAuthExpired?: () => void;
  onSignal?: (payload: Uint8Array) => void;
}

const HEARTBEAT_INTERVAL_MS = 25_000;
const BASE_RECONNECT_DELAY_MS = 400;
const MAX_RECONNECT_DELAY_MS = 10_000;
const AUTH_HALT_CLOSE_CODES = new Set([1008, 4401, 4403]);

/**
 * Resilient WebSocket CRDT sync, WebRTC signaling & ephemeral Awareness provider.
 * Uses short-lived ticket auth (`?ticket=`), state-vector diff handshake (no redundant
 * full-doc upload), 25s heartbeat ping/pong, jittered exponential backoff, and clean
 * halt on auth error/expiry codes (`1008`, `4401`, `4403`).
 */
export class VeloCanvasWsProvider {
  public readonly awareness: Awareness;
  private ws: WebSocket | null = null;
  private readonly wsUrl: string;
  private readonly roomId: string;
  private readonly doc: Y.Doc;
  private readonly staticTicket?: string;
  private readonly getTicket?: () => Promise<string | null>;
  private readonly offlineQueue?: OfflineSessionQueue;
  private readonly onStatusChange?: (status: ConnectionStatus) => void;
  private readonly onPeersChange?: (peers: PeerAwarenessState[]) => void;
  private readonly onAuthError?: (code: number, reason: string) => void;
  private readonly onAuthExpired?: () => void;
  private readonly onSignal?: (payload: Uint8Array) => void;

  private mode: SyncProviderMode;
  private overrideTicket: string | null = null;
  private connectGen = 0;
  private authHalted = false;
  private authExpiredFired = false;
  private awaitingInitialSyncAck = false;

  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private awaitingPong = false;
  private destroyed = false;
  private status: ConnectionStatus = "offline";
  private pendingResumeResolve: (() => void) | null = null;
  private pendingResumeReject: ((err: Error) => void) | null = null;

  private docUpdateHandler: (update: Uint8Array, origin: unknown) => void;
  private awarenessUpdateHandler: (
    changes: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown
  ) => void;

  constructor(options: WebSocketProviderOptions) {
    this.wsUrl = options.wsUrl;
    this.roomId = options.roomId;
    this.doc = options.doc;
    this.staticTicket = options.ticket;
    this.getTicket = options.getTicket;
    this.mode = options.mode ?? "sync";
    this.offlineQueue = options.offlineQueue;
    this.onStatusChange = options.onStatusChange;
    this.onPeersChange = options.onPeersChange;
    this.onAuthError = options.onAuthError;
    this.onAuthExpired = options.onAuthExpired;
    this.onSignal = options.onSignal;

    this.awareness = new Awareness(this.doc);
    this.awareness.setLocalState({
      user: options.user,
      cursor: null,
      selectedNodeIds: [],
    });

    this.docUpdateHandler = (update: Uint8Array, origin: unknown) => {
      if (origin === "remote" || origin === "indexeddb") return;
      if (this.status === "auth-expired" && this.offlineQueue) {
        void this.offlineQueue.enqueue(this.roomId, update).catch(() => undefined);
        return;
      }
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.sendBinary(encodeFrame(MessageType.SyncUpdate, update));
      } else if (this.mode === "sync" && this.authHalted && this.offlineQueue) {
        void this.offlineQueue.enqueue(this.roomId, update).catch(() => undefined);
      }
    };

    this.awarenessUpdateHandler = ({ added, updated, removed }, origin) => {
      this.emitPeers();
      if (origin === "remote") return;
      const changed = added.concat(updated, removed);
      if (changed.length > 0) {
        const encoded = encodeAwarenessUpdate(this.awareness, changed);
        this.sendBinary(encodeFrame(MessageType.Awareness, encoded));
      }
    };

    this.doc.on("update", this.docUpdateHandler);
    this.awareness.on("update", this.awarenessUpdateHandler);

    if (typeof window !== "undefined") {
      window.addEventListener("online", this.handleBrowserOnline);
      window.addEventListener("offline", this.handleBrowserOffline);
      window.addEventListener("beforeunload", this.handleBeforeUnload);
    }

    if (this.mode === "sync") {
      this.connect();
    }
  }

  public getStatus(): ConnectionStatus {
    return this.status;
  }

  public updateUser(user: { id: string; name: string; color: string }): void {
    const current = this.awareness.getLocalState() ?? {};
    this.awareness.setLocalState({ ...current, user });
  }

  public updateCursor(cursor: { x: number; y: number } | null): void {
    const current = this.awareness.getLocalState() ?? {};
    this.awareness.setLocalState({ ...current, cursor });
  }

  public updateSelection(selectedNodeIds: string[]): void {
    const current = this.awareness.getLocalState() ?? {};
    this.awareness.setLocalState({ ...current, selectedNodeIds });
  }

  public updateViewport(viewport: { x: number; y: number; zoom: number }): void {
    const current = this.awareness.getLocalState() ?? {};
    this.awareness.setLocalState({ ...current, viewport });
  }

  public sendSignal(payload: Uint8Array): void {
    this.sendBinary(encodeFrame(MessageType.Signal, payload));
  }

  /**
   * Re-authenticates after `auth-expired` / auth halt using a freshly issued ticket
   * and flushes any queued offline Yjs updates once connected and synced.
   */
  public resumeWithTicket(ticket: string): Promise<void> {
    if (this.destroyed) {
      return Promise.reject(new Error("WebSocket provider has been destroyed"));
    }
    this.clearReconnectTimer();
    this.settlePendingResume(new Error("Superseded by a newer resumeWithTicket call"));

    this.mode = "sync";
    this.authHalted = false;
    this.authExpiredFired = false;
    this.reconnectAttempt = 0;
    this.overrideTicket = ticket;

    if (this.ws) {
      this.stopHeartbeat();
      const stale = this.ws;
      this.ws = null;
      stale.onopen = null;
      stale.onmessage = null;
      stale.onclose = null;
      stale.onerror = null;
      stale.close();
    }

    return new Promise<void>((resolve, reject) => {
      this.pendingResumeResolve = resolve;
      this.pendingResumeReject = reject;
      this.connect();
    });
  }

  private settlePendingResume(error?: Error): void {
    const resolve = this.pendingResumeResolve;
    const reject = this.pendingResumeReject;
    this.pendingResumeResolve = null;
    this.pendingResumeReject = null;
    if (error) {
      reject?.(error);
    } else {
      resolve?.();
    }
  }

  private setStatus(next: ConnectionStatus): void {
    if (this.status !== next) {
      this.status = next;
      this.onStatusChange?.(next);
    }
  }

  private handleBrowserOnline = () => {
    if (this.destroyed || this.mode !== "sync" || this.authHalted) return;
    this.reconnectAttempt = 0;
    this.connect();
  };

  private handleBrowserOffline = () => {
    this.clearReconnectTimer();
    this.stopHeartbeat();
    this.ws?.close();
    if (this.status !== "auth-expired") {
      this.setStatus("offline");
    }
  };

  private handleBeforeUnload = () => {
    removeAwarenessStates(this.awareness, [this.doc.clientID], "local");
  };

  public connect(): void {
    if (this.destroyed || this.mode !== "sync" || this.authHalted) return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const gen = ++this.connectGen;
    this.setStatus("connecting");

    const oneShotTicket = this.overrideTicket;
    if (oneShotTicket !== null) {
      this.overrideTicket = null;
      this.openSocket(oneShotTicket, gen);
      return;
    }

    if (this.getTicket) {
      void this.getTicket()
        .then((ticket) => {
          if (this.destroyed || gen !== this.connectGen || this.authHalted) return;
          if (ticket === null) {
            this.setStatus("offline");
            this.settlePendingResume(new Error("No ticket available"));
            return;
          }
          this.openSocket(ticket, gen);
        })
        .catch((err) => {
          if (this.destroyed || gen !== this.connectGen || this.authHalted) return;
          this.setStatus("offline");
          this.settlePendingResume(err instanceof Error ? err : new Error(String(err)));
          this.scheduleReconnect();
        });
      return;
    }

    this.openSocket(this.staticTicket ?? null, gen);
  }

  private openSocket(ticket: string | null, gen: number): void {
    if (this.destroyed || gen !== this.connectGen || this.authHalted) return;

    const base = this.wsUrl.replace(/\/$/, "");
    const query = ticket ? `?ticket=${encodeURIComponent(ticket)}` : "";
    const url = `${base}/rooms/${encodeURIComponent(this.roomId)}${query}`;

    try {
      const ws = new WebSocket(url);
      ws.binaryType = "arraybuffer";
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws || this.destroyed) return;
        this.reconnectAttempt = 0;
        this.awaitingInitialSyncAck = true;
        this.setStatus("connected");
        this.startHeartbeat(ws);

        // Send SyncStep1 (our state vector) so server responds with missing diff only
        const sv = Y.encodeStateVector(this.doc);
        this.sendBinary(encodeFrame(MessageType.SyncStep1, sv));

        // Broadcast our local awareness state
        const aw = encodeAwarenessUpdate(this.awareness, [this.doc.clientID]);
        this.sendBinary(encodeFrame(MessageType.Awareness, aw));

        if (!this.offlineQueue) {
          this.settlePendingResume();
        }
      };

      ws.onmessage = (event: MessageEvent) => {
        if (this.ws !== ws || this.destroyed) return;
        let bytes: Uint8Array;
        if (event.data instanceof ArrayBuffer) {
          bytes = new Uint8Array(event.data);
        } else if (event.data instanceof Uint8Array) {
          bytes = event.data;
        } else {
          return;
        }

        let msg: ReturnType<typeof decodeFrame>;
        try {
          msg = decodeFrame(bytes);
        } catch {
          return;
        }

        switch (msg.type) {
          case MessageType.SyncStep1: {
            const diff = Y.encodeStateAsUpdate(this.doc, msg.payload);
            this.sendBinary(encodeFrame(MessageType.SyncStep2, diff));
            break;
          }
          case MessageType.SyncStep2: {
            if (msg.payload.byteLength > 0) {
              Y.applyUpdate(this.doc, msg.payload, "remote");
            }
            if (this.awaitingInitialSyncAck) {
              this.awaitingInitialSyncAck = false;
              if (this.offlineQueue) {
                void this.flushOfflineQueue(ws).finally(() => {
                  if (this.ws === ws && !this.destroyed) {
                    this.settlePendingResume();
                  }
                });
              } else {
                this.settlePendingResume();
              }
            }
            break;
          }
          case MessageType.SyncUpdate: {
            if (msg.payload.byteLength > 0) {
              Y.applyUpdate(this.doc, msg.payload, "remote");
            }
            break;
          }
          case MessageType.Awareness: {
            if (msg.payload.byteLength > 0) {
              applyAwarenessUpdate(this.awareness, msg.payload, "remote");
            }
            break;
          }
          case MessageType.Ping: {
            this.sendBinary(encodeFrame(MessageType.Pong));
            break;
          }
          case MessageType.Pong: {
            this.awaitingPong = false;
            break;
          }
          case MessageType.Signal: {
            this.onSignal?.(msg.payload);
            break;
          }
          default:
            break;
        }
      };

      ws.onclose = (event: CloseEvent) => {
        if (this.ws === ws) {
          this.ws = null;
        }
        this.stopHeartbeat();
        this.awaitingInitialSyncAck = false;

        const code = event?.code ?? 1006;
        const reason = event?.reason ?? "";

        if (AUTH_HALT_CLOSE_CODES.has(code)) {
          this.authHalted = true;
          this.clearReconnectTimer();
          if (code === 4401) {
            this.setStatus("auth-expired");
            this.settlePendingResume(new Error(reason || "Session expired"));
            if (!this.authExpiredFired) {
              this.authExpiredFired = true;
              if (this.onAuthExpired) {
                this.onAuthExpired();
              } else {
                this.onAuthError?.(code, reason || "Session expired");
              }
            }
          } else {
            this.setStatus("offline");
            this.settlePendingResume(new Error(reason || "Unauthorized"));
            this.onAuthError?.(code, reason || "Unauthorized");
          }
          return;
        }

        this.setStatus("offline");
        this.settlePendingResume(new Error(reason || `Connection closed (${code})`));
        this.scheduleReconnect();
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch (err) {
      this.setStatus("offline");
      this.settlePendingResume(err instanceof Error ? err : new Error(String(err)));
      this.scheduleReconnect();
    }
  }

  private async flushOfflineQueue(ws: WebSocket): Promise<void> {
    if (!this.offlineQueue || this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      await this.offlineQueue.flushAndClear(this.roomId, async (merged) => {
        if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) {
          throw new Error("Socket closed before queued offline updates could be flushed");
        }
        ws.send(encodeFrame(MessageType.SyncUpdate, merged));
      });
    } catch {
      // Queue remains safely intact for the next successful connection
    }
  }

  private startHeartbeat(ws: WebSocket): void {
    this.stopHeartbeat();
    this.awaitingPong = false;
    this.heartbeatTimer = setInterval(() => {
      if (this.destroyed || this.ws !== ws || ws.readyState !== WebSocket.OPEN) {
        this.stopHeartbeat();
        return;
      }
      if (this.awaitingPong) {
        this.stopHeartbeat();
        ws.close(4000, "Heartbeat timeout");
        return;
      }
      this.awaitingPong = true;
      this.sendBinary(encodeFrame(MessageType.Ping));
    }, HEARTBEAT_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.awaitingPong = false;
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.destroyed || this.mode !== "sync" || this.authHalted || this.reconnectTimer) return;
    const baseDelay = Math.min(
      MAX_RECONNECT_DELAY_MS,
      BASE_RECONNECT_DELAY_MS * Math.pow(1.6, this.reconnectAttempt)
    );
    const jittered = Math.round(baseDelay * (0.75 + Math.random() * 0.5));
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, jittered);
  }

  private sendBinary(data: Uint8Array): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(data);
    }
  }

  private emitPeers(): void {
    const peers: PeerAwarenessState[] = [];
    this.awareness.getStates().forEach((state, clientId) => {
      if (clientId === this.doc.clientID || !state?.user) return;
      peers.push({
        clientId,
        user: state.user,
        cursor: state.cursor ?? null,
        selectedNodeIds: Array.isArray(state.selectedNodeIds) ? state.selectedNodeIds : [],
        viewport: state.viewport,
      });
    });
    this.onPeersChange?.(peers);
  }

  public destroy(): void {
    this.destroyed = true;
    this.connectGen += 1;
    this.clearReconnectTimer();
    this.stopHeartbeat();
    this.settlePendingResume(new Error("WebSocket provider destroyed"));
    this.doc.off("update", this.docUpdateHandler);
    this.awareness.off("update", this.awarenessUpdateHandler);
    removeAwarenessStates(this.awareness, [this.doc.clientID], "local");
    this.ws?.close();
    this.ws = null;
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.handleBrowserOnline);
      window.removeEventListener("offline", this.handleBrowserOffline);
      window.removeEventListener("beforeunload", this.handleBeforeUnload);
    }
  }
}
