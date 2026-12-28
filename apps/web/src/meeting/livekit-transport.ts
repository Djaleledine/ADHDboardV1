import type {
  CallConnectionState,
  CallStateSnapshot,
  CallTransport,
  CallTransportConnectOptions,
  MeetingParticipant,
} from "./call-transport";

export interface LiveKitTransportOptions {
  localUserId: string;
  localUserName: string;
  tokenEndpoint?: string;
  fetchFn?: typeof fetch;
}

interface LiveKitTokenResponse {
  token: string;
  serverUrl: string;
  roomName?: string;
}

interface LiveKitParticipantLike {
  identity: string;
  name?: string;
  isMicrophoneEnabled?: boolean;
  isSpeaking?: boolean;
}

interface LiveKitRoomLike {
  localParticipant: {
    identity: string;
    name?: string;
    isMicrophoneEnabled?: boolean;
    setMicrophoneEnabled: (enabled: boolean) => Promise<unknown>;
  };
  remoteParticipants: Map<string, LiveKitParticipantLike>;
  connect: (url: string, token: string) => Promise<void>;
  disconnect: () => Promise<void>;
  on: (event: string, cb: (...args: unknown[]) => void) => void;
}

interface LiveKitModuleLike {
  Room: new (options?: Record<string, unknown>) => LiveKitRoomLike;
  RoomEvent?: Record<string, string>;
}

/**
 * LiveKit SFU `CallTransport` adapter for calls exceeding the P2P mesh threshold (`>= 5` peers).
 * Lazy-loads `livekit-client` only when joining a LiveKit room.
 */
export class LiveKitCallTransport implements CallTransport {
  public readonly provider = "livekit" as const;

  private readonly localUserId: string;
  private readonly localUserName: string;
  private readonly tokenEndpoint: string;
  private readonly fetchFn: typeof fetch;

  private room: LiveKitRoomLike | null = null;
  private state: CallConnectionState = "idle";
  private roomId: string | null = null;
  private muted = false;
  private participants: MeetingParticipant[] = [];
  private stateListeners = new Set<(snapshot: CallStateSnapshot) => void>();
  private streamListeners = new Set<(participantId: string, stream: MediaStream) => void>();
  private lastError: string | undefined;

  constructor(options: LiveKitTransportOptions) {
    this.localUserId = options.localUserId;
    this.localUserName = options.localUserName;
    this.tokenEndpoint = options.tokenEndpoint ?? "/api/meetings/livekit-token";
    this.fetchFn = options.fetchFn ?? ((...args) => globalThis.fetch(...args));
  }

  public async join(
    roomId: string,
    token?: string,
    options?: CallTransportConnectOptions
  ): Promise<void> {
    this.roomId = roomId;
    this.lastError = undefined;
    this.setState("connecting");

    try {
      let livekitToken = token ?? "";
      let serverUrl = options?.serverUrl ?? "";

      if (!livekitToken || !serverUrl) {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
        const res = await this.fetchFn(this.tokenEndpoint, {
          method: "POST",
          headers,
          body: JSON.stringify({
            boardId: roomId,
            displayName: options?.displayName ?? this.localUserName,
          }),
        });
        if (!res.ok) {
          const detail = await res.text().catch(() => "");
          throw new Error(
            detail || `LiveKit token request failed with status ${res.status}`
          );
        }
        const payload = (await res.json()) as Partial<LiveKitTokenResponse>;
        if (!payload.token || !payload.serverUrl) {
          throw new Error("Server returned an incomplete LiveKit token payload.");
        }
        livekitToken = payload.token;
        serverUrl = payload.serverUrl;
      }

      const modId = "livekit-client";
      const lk = (await import(/* webpackIgnore: true */ modId).catch((err) => {
        throw new Error(
          `LiveKit SDK (livekit-client) is not installed: ${
            err instanceof Error ? err.message : String(err)
          }`
        );
      })) as LiveKitModuleLike;

      const room = new lk.Room({ adaptiveStream: true, dynacast: true });
      this.room = room;
      const ev = lk.RoomEvent ?? {};

      const refreshParticipants = () => {
        this.syncParticipants(room);
        this.emitState();
      };

      room.on(ev.ParticipantConnected ?? "participantConnected", refreshParticipants);
      room.on(ev.ParticipantDisconnected ?? "participantDisconnected", refreshParticipants);
      room.on(ev.TrackMuted ?? "trackMuted", refreshParticipants);
      room.on(ev.TrackUnmuted ?? "trackUnmuted", refreshParticipants);
      room.on(ev.ActiveSpeakersChanged ?? "activeSpeakersChanged", refreshParticipants);
      room.on(ev.Reconnecting ?? "reconnecting", () => this.setState("reconnecting"));
      room.on(ev.Reconnected ?? "reconnected", () => this.setState("connected"));
      room.on(ev.Disconnected ?? "disconnected", () => {
        this.participants = [];
        this.setState("disconnected");
      });
      room.on(ev.TrackSubscribed ?? "trackSubscribed", (...args: unknown[]) => {
        const track = args[0] as { kind?: string; mediaStreamTrack?: MediaStreamTrack } | undefined;
        const participant = args[2] as LiveKitParticipantLike | undefined;
        if (track?.kind === "audio" && track.mediaStreamTrack && participant?.identity) {
          const stream = new MediaStream([track.mediaStreamTrack]);
          for (const cb of this.streamListeners) {
            cb(participant.identity, stream);
          }
        }
      });

      await room.connect(serverUrl, livekitToken);
      await room.localParticipant.setMicrophoneEnabled(!this.muted);
      this.syncParticipants(room);
      this.setState("connected");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to join LiveKit room";
      this.room = null;
      this.setState("error", message);
      throw err instanceof Error ? err : new Error(message);
    }
  }

  public async leave(): Promise<void> {
    if (this.room) {
      try {
        await this.room.disconnect();
      } catch {
        // Ignore disconnect error on already-closed room.
      }
      this.room = null;
    }
    this.participants = [];
    this.roomId = null;
    this.setState("disconnected");
  }

  public async toggleMute(muted?: boolean): Promise<boolean> {
    const next = typeof muted === "boolean" ? muted : !this.muted;
    if (this.room) {
      await this.room.localParticipant.setMicrophoneEnabled(!next);
    }
    this.muted = next;
    this.participants = this.participants.map((p) =>
      p.isLocal ? { ...p, muted: next } : p
    );
    this.emitState();
    return this.muted;
  }

  public getParticipants(): MeetingParticipant[] {
    return this.participants.map((p) => ({ ...p }));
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
    return () => {
      this.streamListeners.delete(cb);
    };
  }

  private syncParticipants(room: LiveKitRoomLike): void {
    const now = Date.now();
    const list: MeetingParticipant[] = [
      {
        id: room.localParticipant.identity || this.localUserId,
        name: room.localParticipant.name?.trim() || this.localUserName,
        isLocal: true,
        muted: this.muted,
        joinedAtMs: now,
      },
    ];
    for (const remote of room.remoteParticipants.values()) {
      list.push({
        id: remote.identity,
        name: remote.name?.trim() || remote.identity,
        isLocal: false,
        muted: remote.isMicrophoneEnabled === false,
        speaking: Boolean(remote.isSpeaking),
        joinedAtMs: now,
      });
    }
    this.participants = list;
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
