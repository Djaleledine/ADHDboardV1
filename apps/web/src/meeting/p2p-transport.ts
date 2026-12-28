import { decodeSignal, encodeSignal, type SignalEnvelope } from "@velocanvas/sync";
import type {
  CallConnectionState,
  CallStateSnapshot,
  CallTransport,
  CallTransportConnectOptions,
  MeetingParticipant,
  SignalBridge,
} from "./call-transport";

export interface P2pTransportOptions {
  localUserId: string;
  localUserName: string;
  signalBridge?: SignalBridge;
  iceServers?: RTCIceServer[];
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

interface PeerEntry {
  pc: RTCPeerConnection;
  participant: MeetingParticipant;
  makingOffer: boolean;
  ignoreOffer: boolean;
  pendingIce: RTCIceCandidateInit[];
  remoteStream: MediaStream | null;
}

/**
 * Built-in full-mesh P2P WebRTC audio huddle implementing `CallTransport`.
 * Signals SDP offers/answers/ICE candidates over `VeloCanvasWsProvider` (`MessageType.Signal = 8`)
 * using the polite-peer pattern to eliminate offer glare.
 */
export class P2pCallTransport implements CallTransport {
  public readonly provider = "p2p" as const;

  private readonly localUserId: string;
  private readonly localUserName: string;
  private readonly signalBridge?: SignalBridge;
  private readonly iceServers: RTCIceServer[];

  private state: CallConnectionState = "idle";
  private roomId: string | null = null;
  private muted = false;
  private localStream: MediaStream | null = null;
  private ownsLocalStream = false;
  private peers = new Map<string, PeerEntry>();
  private unsubscribeSignal: (() => void) | null = null;
  private stateListeners = new Set<(snapshot: CallStateSnapshot) => void>();
  private streamListeners = new Set<(participantId: string, stream: MediaStream) => void>();
  private lastError: string | undefined;

  constructor(options: P2pTransportOptions) {
    this.localUserId = options.localUserId;
    this.localUserName = options.localUserName;
    this.signalBridge = options.signalBridge;
    this.iceServers =
      options.iceServers && options.iceServers.length > 0
        ? options.iceServers
        : parseEnvIceServers();
  }

  public async join(
    roomId: string,
    _token?: string,
    options?: CallTransportConnectOptions
  ): Promise<void> {
    if (!this.signalBridge) {
      this.setState("error", "Signaling bridge unavailable for P2P huddle.");
      throw new Error("Signaling bridge unavailable for P2P huddle.");
    }

    if (this.state === "connected" || this.state === "connecting") {
      await this.leave();
    }

    this.roomId = roomId;
    this.lastError = undefined;
    this.setState("connecting");

    try {
      if (options?.localStream) {
        this.localStream = options.localStream;
        this.ownsLocalStream = false;
      } else if (
        typeof navigator !== "undefined" &&
        typeof navigator.mediaDevices?.getUserMedia === "function"
      ) {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        this.ownsLocalStream = true;
      }

      if (this.localStream) {
        for (const track of this.localStream.getAudioTracks()) {
          track.enabled = !this.muted;
        }
      }

      this.unsubscribeSignal?.();
      this.unsubscribeSignal = this.signalBridge.onSignal
        ? this.signalBridge.onSignal((raw) => {
            void this.handleRawSignal(raw);
          })
        : null;

      this.sendEnvelope({
        fromId: this.localUserId,
        toId: "*",
        kind: "join",
        data: { name: options?.displayName ?? this.localUserName, muted: this.muted },
      });

      this.setState("connected");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to join P2P huddle";
      this.cleanupPeersAndMedia();
      this.setState("error", message);
      throw err instanceof Error ? err : new Error(message);
    }
  }

  public async leave(): Promise<void> {
    if (this.roomId && this.signalBridge) {
      try {
        this.sendEnvelope({
          fromId: this.localUserId,
          toId: "*",
          kind: "leave",
        });
      } catch {
        // Socket may already be closed during teardown.
      }
    }
    this.unsubscribeSignal?.();
    this.unsubscribeSignal = null;
    this.cleanupPeersAndMedia();
    this.roomId = null;
    this.setState("disconnected");
  }

  public async toggleMute(muted?: boolean): Promise<boolean> {
    this.muted = typeof muted === "boolean" ? muted : !this.muted;
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !this.muted;
      }
    }
    this.emitState();
    return this.muted;
  }

  public getParticipants(): MeetingParticipant[] {
    const list: MeetingParticipant[] = [];
    if (this.roomId) {
      list.push({
        id: this.localUserId,
        name: this.localUserName,
        isLocal: true,
        muted: this.muted,
        joinedAtMs: Date.now(),
      });
    }
    for (const entry of this.peers.values()) {
      list.push({ ...entry.participant });
    }
    return list;
  }

  public onStateChange(cb: (snapshot: CallStateSnapshot) => void): () => void {
    this.stateListeners.add(cb);
    cb(this.snapshot());
    return () => {
      this.stateListeners.delete(cb);
    };
  }

  public onRemoteStream(cb: (participantId: string, stream: MediaStream) => void): () => void {
    this.streamListeners.add(cb);
    for (const [peerId, entry] of this.peers.entries()) {
      if (entry.remoteStream) {
        cb(peerId, entry.remoteStream);
      }
    }
    return () => {
      this.streamListeners.delete(cb);
    };
  }

  /** Direct entry point for wiring external signal events in tests or providers. */
  public async handleIncomingSignal(raw: Uint8Array): Promise<void> {
    await this.handleRawSignal(raw);
  }

  private async handleRawSignal(raw: Uint8Array): Promise<void> {
    let envelope: SignalEnvelope;
    try {
      envelope = decodeSignal(raw);
    } catch {
      return;
    }

    if (envelope.fromId === this.localUserId) return;
    if (envelope.toId !== "*" && envelope.toId !== this.localUserId) return;

    const peerId = envelope.fromId;

    if (envelope.kind === "leave") {
      this.removePeer(peerId);
      this.emitState();
      return;
    }

    if (envelope.kind === "join") {
      const meta =
        envelope.data && typeof envelope.data === "object"
          ? (envelope.data as { name?: string; muted?: boolean })
          : {};
      const entry = this.getOrCreatePeer(peerId, meta.name, meta.muted);
      // Initiate offer deterministically only from one side to avoid unnecessary glare.
      if (this.localUserId.localeCompare(peerId) < 0) {
        await this.createAndSendOffer(peerId, entry);
      }
      this.emitState();
      return;
    }

    const entry = this.getOrCreatePeer(peerId);
    const pc = entry.pc;
    const isPolite = this.localUserId.localeCompare(peerId) > 0;

    if (envelope.kind === "offer" || envelope.kind === "answer") {
      const desc = envelope.data as RTCSessionDescriptionInit | undefined;
      if (!desc || typeof desc.sdp !== "string" || !desc.type) return;

      const offerCollision =
        desc.type === "offer" && (entry.makingOffer || pc.signalingState !== "stable");
      entry.ignoreOffer = !isPolite && offerCollision;
      if (entry.ignoreOffer) return;

      try {
        await pc.setRemoteDescription(desc);
        await this.flushPendingIce(entry);
        if (desc.type === "offer") {
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          this.sendEnvelope({
            fromId: this.localUserId,
            toId: peerId,
            kind: "answer",
            data: pc.localDescription ?? answer,
          });
        }
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : "SDP negotiation error";
        this.emitState();
      }
      return;
    }

    if (envelope.kind === "ice") {
      const candidate = envelope.data as RTCIceCandidateInit | undefined;
      if (!candidate) return;
      if (!pc.remoteDescription) {
        entry.pendingIce.push(candidate);
        return;
      }
      try {
        await pc.addIceCandidate(candidate);
      } catch {
        if (!entry.ignoreOffer) {
          this.lastError = "Failed to add remote ICE candidate";
        }
      }
    }
  }

  private getOrCreatePeer(
    peerId: string,
    name?: string,
    muted?: boolean
  ): PeerEntry {
    const existing = this.peers.get(peerId);
    if (existing) {
      if (typeof name === "string" && name.trim()) {
        existing.participant.name = name.trim();
      }
      if (typeof muted === "boolean") {
        existing.participant.muted = muted;
      }
      return existing;
    }

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const entry: PeerEntry = {
      pc,
      participant: {
        id: peerId,
        name: name?.trim() || `Peer ${peerId.slice(0, 6)}`,
        isLocal: false,
        muted: Boolean(muted),
        joinedAtMs: Date.now(),
      },
      makingOffer: false,
      ignoreOffer: false,
      pendingIce: [],
      remoteStream: null,
    };

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (event) => {
      if (!event.candidate) return;
      this.sendEnvelope({
        fromId: this.localUserId,
        toId: peerId,
        kind: "ice",
        data: typeof event.candidate.toJSON === "function" ? event.candidate.toJSON() : event.candidate,
      });
    };

    pc.onnegotiationneeded = () => {
      if (pc.signalingState !== "stable") return;
      void this.createAndSendOffer(peerId, entry);
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      entry.remoteStream = stream;
      for (const cb of this.streamListeners) {
        cb(peerId, stream);
      }
      this.emitState();
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        this.removePeer(peerId);
        this.emitState();
      }
    };

    this.peers.set(peerId, entry);
    return entry;
  }

  private async createAndSendOffer(peerId: string, entry: PeerEntry): Promise<void> {
    try {
      entry.makingOffer = true;
      const offer = await entry.pc.createOffer();
      if (entry.pc.signalingState !== "stable") return;
      await entry.pc.setLocalDescription(offer);
      this.sendEnvelope({
        fromId: this.localUserId,
        toId: peerId,
        kind: "offer",
        data: entry.pc.localDescription ?? offer,
      });
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : "Failed to create WebRTC offer";
      this.emitState();
    } finally {
      entry.makingOffer = false;
    }
  }

  private async flushPendingIce(entry: PeerEntry): Promise<void> {
    if (entry.pendingIce.length === 0) return;
    const queue = entry.pendingIce.splice(0);
    for (const candidate of queue) {
      try {
        await entry.pc.addIceCandidate(candidate);
      } catch {
        // Ignore stale candidate after remote reset.
      }
    }
  }

  private removePeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    this.peers.delete(peerId);
    entry.pc.onicecandidate = null;
    entry.pc.ontrack = null;
    entry.pc.onnegotiationneeded = null;
    entry.pc.onconnectionstatechange = null;
    entry.pc.close();
  }

  private cleanupPeersAndMedia(): void {
    for (const peerId of Array.from(this.peers.keys())) {
      this.removePeer(peerId);
    }
    if (this.ownsLocalStream && this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
    }
    this.localStream = null;
    this.ownsLocalStream = false;
  }

  private sendEnvelope(envelope: SignalEnvelope): void {
    if (!this.signalBridge) return;
    this.signalBridge.sendSignal(encodeSignal(envelope));
  }

  private setState(next: CallConnectionState, error?: string): void {
    this.state = next;
    this.lastError = error;
    this.emitState();
  }

  private snapshot(): CallStateSnapshot {
    return {
      state: this.state,
      provider: this.provider,
      roomId: this.roomId,
      muted: this.muted,
      participants: this.getParticipants(),
      ...(this.lastError ? { error: this.lastError } : {}),
    };
  }

  private emitState(): void {
    const snap = this.snapshot();
    for (const cb of this.stateListeners) {
      cb(snap);
    }
  }
}

function parseEnvIceServers(): RTCIceServer[] {
  const raw =
    typeof process !== "undefined" ? process.env.NEXT_PUBLIC_ICE_SERVERS : undefined;
  if (!raw) return DEFAULT_ICE_SERVERS;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as RTCIceServer[];
    }
  } catch {
    // Fall back to default STUN servers on malformed env override.
  }
  return DEFAULT_ICE_SERVERS;
}
