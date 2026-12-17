import * as Y from "yjs";
import {
  Awareness,
  encodeAwarenessUpdate,
  applyAwarenessUpdate,
  removeAwarenessStates,
} from "y-protocols/awareness";
import { decodeFrame, encodeFrame, MessageType } from "./protocol.js";
import type { PeerAwarenessState } from "./schema.js";

export type ConnectionStatus = "connecting" | "connected" | "offline";

export interface WebSocketProviderOptions {
  wsUrl: string;
  roomId: string;
  doc: Y.Doc;
  user: { id: string; name: string; color: string };
  onStatusChange?: (status: ConnectionStatus) => void;
  onPeersChange?: (peers: PeerAwarenessState[]) => void;
}

/**
 * Resilient WebSocket CRDT sync & ephemeral Awareness provider.
 * Handles offline queuing, exponential backoff reconnection, state-vector sync,
 * and live multiplayer cursors + selection presence.
 */
export class VeloCanvasWsProvider {
  public readonly awareness: Awareness;
  private ws: WebSocket | null = null;
  private readonly wsUrl: string;
  private readonly roomId: string;
  private readonly doc: Y.Doc;
  private readonly onStatusChange?: (status: ConnectionStatus) => void;
  private readonly onPeersChange?: (peers: PeerAwarenessState[]) => void;

  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;
  private status: ConnectionStatus = "offline";

  private docUpdateHandler: (update: Uint8Array, origin: unknown) => void;
  private awarenessUpdateHandler: (
    changes: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown
  ) => void;

  constructor(options: WebSocketProviderOptions) {
    this.wsUrl = options.wsUrl;
    this.roomId = options.roomId;
    this.doc = options.doc;
    this.onStatusChange = options.onStatusChange;
    this.onPeersChange = options.onPeersChange;

    this.awareness = new Awareness(this.doc);
    this.awareness.setLocalState({
      user: options.user,
      cursor: null,
      selectedNodeIds: [],
    });

    this.docUpdateHandler = (update: Uint8Array, origin: unknown) => {
      if (origin === "remote" || origin === "indexeddb") return;
      this.sendBinary(encodeFrame(MessageType.SyncUpdate, update));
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

    this.connect();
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

  private setStatus(next: ConnectionStatus): void {
    if (this.status !== next) {
      this.status = next;
      this.onStatusChange?.(next);
    }
  }

  private handleBrowserOnline = () => {
    this.reconnectAttempt = 0;
    this.connect();
  };

  private handleBrowserOffline = () => {
    this.ws?.close();
    this.setStatus("offline");
  };

  private handleBeforeUnload = () => {
    removeAwarenessStates(this.awareness, [this.doc.clientID], "local");
  };

  public connect(): void {
    if (this.destroyed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.setStatus("connecting");
    const base = this.wsUrl.replace(/\/$/, "");
    const url = `${base}/rooms/${encodeURIComponent(this.roomId)}`;

    try {
      const ws = new WebSocket(url);
      ws.binaryType = "arraybuffer";
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectAttempt = 0;
        this.setStatus("connected");

        // Send SyncStep1 (our state vector) to receive missing deltas
        const sv = Y.encodeStateVector(this.doc);
        this.sendBinary(encodeFrame(MessageType.SyncStep1, sv));

        // Send our full local state diff so server gets offline edits immediately
        const fullState = Y.encodeStateAsUpdate(this.doc);
        this.sendBinary(encodeFrame(MessageType.SyncUpdate, fullState));

        // Broadcast our local awareness state
        const aw = encodeAwarenessUpdate(this.awareness, [this.doc.clientID]);
        this.sendBinary(encodeFrame(MessageType.Awareness, aw));
      };

      ws.onmessage = (event: MessageEvent) => {
        if (!(event.data instanceof ArrayBuffer)) return;
        const msg = decodeFrame(new Uint8Array(event.data));
        switch (msg.type) {
          case MessageType.SyncStep1: {
            const diff = Y.encodeStateAsUpdate(this.doc, msg.payload);
            this.sendBinary(encodeFrame(MessageType.SyncStep2, diff));
            break;
          }
          case MessageType.SyncStep2:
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
          default:
            break;
        }
      };

      ws.onclose = () => {
        this.ws = null;
        this.setStatus("offline");
        this.scheduleReconnect();
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      this.setStatus("offline");
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.destroyed || this.reconnectTimer) return;
    const delay = Math.min(10_000, 400 * Math.pow(1.6, this.reconnectAttempt));
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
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
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.doc.off("update", this.docUpdateHandler);
    this.awareness.off("update", this.awarenessUpdateHandler);
    removeAwarenessStates(this.awareness, [this.doc.clientID], "local");
    this.ws?.close();
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.handleBrowserOnline);
      window.removeEventListener("offline", this.handleBrowserOffline);
      window.removeEventListener("beforeunload", this.handleBeforeUnload);
    }
  }
}
