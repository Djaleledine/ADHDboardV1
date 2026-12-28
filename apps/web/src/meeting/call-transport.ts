export type CallProviderKind = "p2p" | "zoom" | "livekit" | "caption-bridge";

export type CallConnectionState = "idle" | "connecting" | "connected" | "reconnecting" | "disconnected" | "error";

export interface MeetingParticipant {
  id: string;
  name: string;
  isLocal: boolean;
  muted: boolean;
  speaking?: boolean;
  joinedAtMs: number;
}

export interface CallStateSnapshot {
  state: CallConnectionState;
  provider: CallProviderKind;
  roomId: string | null;
  muted: boolean;
  participants: MeetingParticipant[];
  error?: string;
}

export interface CallTransportConnectOptions {
  /** Optional container element for embedded SDK transports (e.g., Zoom Component View). */
  container?: HTMLElement | null;
  /** Optional display name shown to peers. */
  displayName?: string;
  /** Optional Zoom meeting number / passcode when using Zoom transport. */
  meetingNumber?: string;
  passcode?: string;
  /** Optional Zoom role (0 = attendee, 1 = host). Server enforces permission. */
  zoomRole?: 0 | 1;
  /** Optional explicit LiveKit server URL override returned by server token endpoint. */
  serverUrl?: string;
  /** Optional pre-fetched audio stream. If omitted, transport may capture mic audio. */
  localStream?: MediaStream | null;
}

/**
 * Provider-agnostic call transport contract implemented by Built-in P2P WebRTC,
 * Zoom Meeting SDK Component View, and LiveKit SFU transports.
 */
export interface CallTransport {
  readonly provider: CallProviderKind;
  join(
    roomId: string,
    token?: string,
    options?: CallTransportConnectOptions
  ): Promise<void>;
  leave(): Promise<void>;
  toggleMute(muted?: boolean): Promise<boolean>;
  getParticipants(): MeetingParticipant[];
  onStateChange(cb: (snapshot: CallStateSnapshot) => void): () => void;
  onRemoteStream?(cb: (participantId: string, stream: MediaStream) => void): () => void;
}

export interface SignalBridge {
  sendSignal(payload: Uint8Array): void;
  onSignal?(cb: (payload: Uint8Array) => void): () => void;
}

export interface TransportFactoryOptions {
  localUserId: string;
  localUserName: string;
  /** Signaling bridge backed by `VeloCanvasWsProvider` (required for `p2p` huddle). */
  signalBridge?: SignalBridge;
  /** Optional STUN/TURN ICE server configuration for P2P WebRTC. */
  iceServers?: RTCIceServer[];
  /** Optional container element for Zoom Component View mounting. */
  container?: HTMLElement | null;
  /** Optional custom fetch implementation (useful for tests or authenticated proxies). */
  fetchFn?: typeof fetch;
  /** Optional endpoint overrides for server-signed SDK tokens. */
  zoomSignatureEndpoint?: string;
  livekitTokenEndpoint?: string;
  /** Optional explicit LiveKit room display name. */
  displayName?: string;
}

/** Default threshold at which we recommend upgrading from mesh P2P to LiveKit SFU. */
export const SFU_UPGRADE_THRESHOLD = 5;

/**
 * Returns `true` when the call participant count warrants upgrading from full-mesh
 * P2P WebRTC to a LiveKit SFU room (5 or more participants).
 */
export function shouldUpgradeToSfu(
  participantCount: number,
  threshold: number = SFU_UPGRADE_THRESHOLD
): boolean {
  if (!Number.isFinite(participantCount) || participantCount < 0) return false;
  return Math.floor(participantCount) >= threshold;
}

/**
 * Light-weight no-op transport used when the user relies solely on external
 * Google Meet / Microsoft Teams with the Chrome Caption Bridge extension.
 */
export class CaptionBridgePassiveTransport implements CallTransport {
  public readonly provider: CallProviderKind = "caption-bridge";
  private state: CallConnectionState = "idle";
  private roomId: string | null = null;
  private muted = false;
  private participants: MeetingParticipant[] = [];
  private listeners = new Set<(snapshot: CallStateSnapshot) => void>();
  private readonly localUserId: string;
  private readonly localUserName: string;

  constructor(localUserId: string, localUserName: string) {
    this.localUserId = localUserId;
    this.localUserName = localUserName;
  }

  public async join(roomId: string): Promise<void> {
    this.roomId = roomId;
    this.state = "connected";
    this.participants = [
      {
        id: this.localUserId,
        name: this.localUserName,
        isLocal: true,
        muted: this.muted,
        joinedAtMs: Date.now(),
      },
    ];
    this.emit();
  }

  public async leave(): Promise<void> {
    this.state = "disconnected";
    this.participants = [];
    this.roomId = null;
    this.emit();
  }

  public async toggleMute(muted?: boolean): Promise<boolean> {
    this.muted = typeof muted === "boolean" ? muted : !this.muted;
    this.participants = this.participants.map((p) =>
      p.isLocal ? { ...p, muted: this.muted } : p
    );
    this.emit();
    return this.muted;
  }

  public getParticipants(): MeetingParticipant[] {
    return this.participants.map((p) => ({ ...p }));
  }

  public onStateChange(cb: (snapshot: CallStateSnapshot) => void): () => void {
    this.listeners.add(cb);
    cb(this.snapshot());
    return () => {
      this.listeners.delete(cb);
    };
  }

  private snapshot(): CallStateSnapshot {
    return {
      state: this.state,
      provider: this.provider,
      roomId: this.roomId,
      muted: this.muted,
      participants: this.getParticipants(),
    };
  }

  private emit(): void {
    const snap = this.snapshot();
    for (const cb of this.listeners) {
      cb(snap);
    }
  }
}

export async function createCallTransport(
  provider: CallProviderKind,
  opts: TransportFactoryOptions
): Promise<CallTransport> {
  switch (provider) {
    case "p2p": {
      const { P2pCallTransport } = await import("./p2p-transport");
      return new P2pCallTransport(opts);
    }
    case "zoom": {
      const { ZoomCallTransport } = await import("./zoom-transport");
      return new ZoomCallTransport({
        localUserId: opts.localUserId,
        localUserName: opts.localUserName,
        container: opts.container ?? null,
        fetchFn: opts.fetchFn,
        signatureEndpoint: opts.zoomSignatureEndpoint,
      });
    }
    case "livekit": {
      const { LiveKitCallTransport } = await import("./livekit-transport");
      return new LiveKitCallTransport({
        localUserId: opts.localUserId,
        localUserName: opts.localUserName,
        fetchFn: opts.fetchFn,
        tokenEndpoint: opts.livekitTokenEndpoint,
      });
    }
    case "caption-bridge":
      return new CaptionBridgePassiveTransport(opts.localUserId, opts.localUserName);
  }
}
