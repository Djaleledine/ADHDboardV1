import type {
  CallConnectionState,
  CallStateSnapshot,
  CallTransport,
  CallTransportConnectOptions,
  MeetingParticipant,
} from "./call-transport";

export interface ZoomTransportOptions {
  localUserId: string;
  localUserName: string;
  container?: HTMLElement | null;
  signatureEndpoint?: string;
  fetchFn?: typeof fetch;
}

interface ZoomEmbeddedClient {
  init(config: Record<string, unknown>): Promise<unknown>;
  join(config: Record<string, unknown>): Promise<unknown>;
  leaveMeeting?: () => Promise<unknown>;
  mute?: (isMuted: boolean) => Promise<unknown>;
  getAttendeeslist?: () => Array<{ userId?: string | number; displayName?: string; muted?: boolean }>;
  on?: (event: string, cb: (payload?: unknown) => void) => void;
}

interface ZoomEmbeddedModule {
  default?: { createClient: () => ZoomEmbeddedClient };
  createClient?: () => ZoomEmbeddedClient;
}

interface ZoomSignatureResponse {
  signature: string;
  sdkKey: string;
}

/**
 * Zoom Meeting SDK (Component View) transport.
 * Lazy-loads `@zoom/meetingsdk/embedded` strictly on `join()` so low-end devices
 * pay zero initial bundle cost when Zoom is not used.
 */
export class ZoomCallTransport implements CallTransport {
  public readonly provider = "zoom" as const;

  private readonly localUserId: string;
  private readonly localUserName: string;
  private readonly signatureEndpoint: string;
  private readonly fetchFn: typeof fetch;
  private container: HTMLElement | null;

  private client: ZoomEmbeddedClient | null = null;
  private state: CallConnectionState = "idle";
  private roomId: string | null = null;
  private muted = false;
  private participants: MeetingParticipant[] = [];
  private listeners = new Set<(snapshot: CallStateSnapshot) => void>();
  private lastError: string | undefined;

  constructor(options: ZoomTransportOptions) {
    this.localUserId = options.localUserId;
    this.localUserName = options.localUserName;
    this.container = options.container ?? null;
    this.signatureEndpoint = options.signatureEndpoint ?? "/api/meetings/zoom-signature";
    this.fetchFn = options.fetchFn ?? ((...args) => globalThis.fetch(...args));
  }

  public setContainer(container: HTMLElement | null): void {
    this.container = container;
  }

  public async join(
    roomId: string,
    token?: string,
    options?: CallTransportConnectOptions
  ): Promise<void> {
    const meetingNumber = (options?.meetingNumber ?? roomId).replace(/\s+/g, "");
    const targetContainer = options?.container ?? this.container;
    if (!targetContainer) {
      this.setState("error", "Zoom Component View requires a mount container element.");
      throw new Error("Zoom Component View requires a mount container element.");
    }

    this.roomId = roomId;
    this.lastError = undefined;
    this.setState("connecting");

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const res = await this.fetchFn(this.signatureEndpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          boardId: roomId,
          meetingNumber,
          role: options?.zoomRole ?? 0,
        }),
      });

      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(
          detail || `Zoom signature request failed with status ${res.status}`
        );
      }

      const signed = (await res.json()) as Partial<ZoomSignatureResponse>;
      if (!signed.signature || !signed.sdkKey) {
        throw new Error("Server returned an incomplete Zoom signature payload.");
      }

      const modId = "@zoom/meetingsdk/embedded";
      const sdkModule = (await import(/* webpackIgnore: true */ modId).catch((err) => {
        throw new Error(
          `Zoom Meeting SDK (@zoom/meetingsdk/embedded) is not installed: ${
            err instanceof Error ? err.message : String(err)
          }`
        );
      })) as ZoomEmbeddedModule;

      const createClient = sdkModule.default?.createClient ?? sdkModule.createClient;
      if (typeof createClient !== "function") {
        throw new Error("Zoom embedded SDK does not export createClient().");
      }

      const client = createClient();
      this.client = client;

      await client.init({
        zoomAppRoot: targetContainer,
        language: "en-US",
        customize: {
          video: {
            isResizable: true,
            viewSizes: { default: { width: 320, height: 180 } },
          },
        },
      });

      await client.join({
        sdkKey: signed.sdkKey,
        signature: signed.signature,
        meetingNumber,
        password: options?.passcode ?? "",
        userName: options?.displayName ?? this.localUserName,
      });

      this.syncParticipantsFromClient();
      client.on?.("user-added", () => {
        this.syncParticipantsFromClient();
        this.emitState();
      });
      client.on?.("user-removed", () => {
        this.syncParticipantsFromClient();
        this.emitState();
      });
      client.on?.("connection-change", (payload) => {
        const stateStr =
          payload && typeof payload === "object" && "state" in payload
            ? String((payload as { state: unknown }).state).toLowerCase()
            : "";
        if (stateStr === "closed") {
          this.setState("disconnected");
        } else if (stateStr === "reconnecting") {
          this.setState("reconnecting");
        } else if (stateStr === "connected") {
          this.setState("connected");
        }
      });

      this.setState("connected");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to join Zoom meeting";
      this.client = null;
      this.setState("error", message);
      throw err instanceof Error ? err : new Error(message);
    }
  }

  public async leave(): Promise<void> {
    if (this.client?.leaveMeeting) {
      try {
        await this.client.leaveMeeting();
      } catch {
        // Ignore teardown errors when meeting already ended.
      }
    }
    this.client = null;
    this.participants = [];
    this.roomId = null;
    this.setState("disconnected");
  }

  public async toggleMute(muted?: boolean): Promise<boolean> {
    const next = typeof muted === "boolean" ? muted : !this.muted;
    if (this.client?.mute) {
      await this.client.mute(next);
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
    this.listeners.add(cb);
    cb(this.snapshot());
    return () => {
      this.listeners.delete(cb);
    };
  }

  private syncParticipantsFromClient(): void {
    const now = Date.now();
    const list: MeetingParticipant[] = [
      {
        id: this.localUserId,
        name: this.localUserName,
        isLocal: true,
        muted: this.muted,
        joinedAtMs: now,
      },
    ];
    const attendees = this.client?.getAttendeeslist?.() ?? [];
    for (const attendee of attendees) {
      const id = attendee.userId !== undefined ? String(attendee.userId) : "";
      if (!id || id === this.localUserId) continue;
      list.push({
        id,
        name: attendee.displayName?.trim() || `Participant ${id}`,
        isLocal: false,
        muted: Boolean(attendee.muted),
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
    for (const cb of this.listeners) {
      cb(snap);
    }
  }
}
