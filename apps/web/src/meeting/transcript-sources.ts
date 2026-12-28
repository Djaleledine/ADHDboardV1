export type TranscriptSourceKind = "mic" | "stt-stream" | "extension-caption" | "simulator";

export type CaptionPlatform = "meet" | "teams" | "unknown";

export interface TranscriptChunk {
  id: string;
  speaker: string;
  text: string;
  isFinal: boolean;
  tsMs: number;
  elapsedSec?: number;
  source: TranscriptSourceKind;
  platform?: CaptionPlatform;
}

export interface TranscriptSourceStatus {
  state: "idle" | "starting" | "listening" | "paired" | "paused" | "stopped" | "error";
  code?: string;
  message?: string;
  platform?: CaptionPlatform | null;
  captionRegionFound?: boolean;
  pairingNonce?: string;
}

export interface TranscriptSource {
  readonly kind: TranscriptSourceKind;
  start(): Promise<void>;
  stop(): Promise<void>;
  onChunk(cb: (chunk: TranscriptChunk) => void): () => void;
  onStatus(cb: (status: TranscriptSourceStatus) => void): () => void;
}

// ---------------------------------------------------------------------------
// Shared Event Emitter Base
// ---------------------------------------------------------------------------

abstract class BaseTranscriptSource implements TranscriptSource {
  public abstract readonly kind: TranscriptSourceKind;
  private chunkListeners = new Set<(chunk: TranscriptChunk) => void>();
  private statusListeners = new Set<(status: TranscriptSourceStatus) => void>();
  protected currentStatus: TranscriptSourceStatus = { state: "idle" };

  public abstract start(): Promise<void>;
  public abstract stop(): Promise<void>;

  public onChunk(cb: (chunk: TranscriptChunk) => void): () => void {
    this.chunkListeners.add(cb);
    return () => {
      this.chunkListeners.delete(cb);
    };
  }

  public onStatus(cb: (status: TranscriptSourceStatus) => void): () => void {
    this.statusListeners.add(cb);
    cb(this.currentStatus);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  protected emitChunk(chunk: TranscriptChunk): void {
    for (const cb of this.chunkListeners) {
      cb(chunk);
    }
  }

  protected setStatus(status: TranscriptSourceStatus): void {
    this.currentStatus = status;
    for (const cb of this.statusListeners) {
      cb(status);
    }
  }
}

function makeChunkId(prefix: string): string {
  const rand =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
}

// ---------------------------------------------------------------------------
// 1. WebSpeechMicSource (local microphone only)
// ---------------------------------------------------------------------------

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

/**
 * Local microphone transcription using the browser Web Speech API (`SpeechRecognition`).
 * Note: captures local mic audio only — remote call speakers require `StreamingSttSource`
 * or `ExtensionCaptionSource`.
 */
export class WebSpeechMicSource extends BaseTranscriptSource {
  public readonly kind = "mic" as const;
  private recognition: SpeechRecognitionLike | null = null;
  private active = false;
  private readonly lang: string;
  private readonly speakerName: string;

  constructor(options?: { lang?: string; speakerName?: string }) {
    super();
    this.lang = options?.lang ?? "en-US";
    this.speakerName = options?.speakerName ?? "You (Mic)";
  }

  public async start(): Promise<void> {
    if (this.active) return;

    const win =
      typeof window !== "undefined"
        ? (window as unknown as {
            SpeechRecognition?: SpeechRecognitionCtor;
            webkitSpeechRecognition?: SpeechRecognitionCtor;
          })
        : null;
    const Ctor = win?.SpeechRecognition ?? win?.webkitSpeechRecognition;

    if (!Ctor) {
      this.setStatus({
        state: "error",
        code: "speech-recognition-unsupported",
        message:
          "Browser SpeechRecognition is unavailable. Use Streaming STT or the Chrome Caption Bridge extension.",
      });
      return;
    }

    this.setStatus({ state: "starting", message: "Starting local microphone recognition…" });
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = this.lang;

    recognition.onstart = () => {
      this.active = true;
      this.setStatus({ state: "listening", message: "Listening to local microphone" });
    };

    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const alt = result?.[0];
        const text = alt?.transcript?.trim();
        if (!text) continue;
        this.emitChunk({
          id: makeChunkId("mic"),
          speaker: this.speakerName,
          text,
          isFinal: Boolean(result?.isFinal),
          tsMs: Date.now(),
          source: "mic",
        });
      }
    };

    recognition.onerror = (event) => {
      if (event.error === "no-speech" || event.error === "aborted") {
        return;
      }
      this.setStatus({
        state: "error",
        code: event.error || "speech-recognition-error",
        message: event.message || `Microphone recognition error: ${event.error}`,
      });
    };

    recognition.onend = () => {
      if (this.active && this.recognition === recognition) {
        try {
          recognition.start();
        } catch {
          this.active = false;
          this.setStatus({ state: "stopped", message: "Microphone recognition stopped." });
        }
      } else {
        this.setStatus({ state: "stopped", message: "Microphone recognition stopped." });
      }
    };

    this.recognition = recognition;
    try {
      recognition.start();
      this.active = true;
    } catch (err) {
      this.active = false;
      this.recognition = null;
      this.setStatus({
        state: "error",
        code: "mic-start-failed",
        message: err instanceof Error ? err.message : "Could not start microphone recognition.",
      });
    }
  }

  public async stop(): Promise<void> {
    this.active = false;
    const rec = this.recognition;
    this.recognition = null;
    if (rec) {
      rec.onend = null;
      rec.onresult = null;
      rec.onerror = null;
      try {
        rec.stop();
      } catch {
        // Ignore already-stopped recognition instance.
      }
    }
    this.setStatus({ state: "stopped", message: "Microphone stopped." });
  }
}

// ---------------------------------------------------------------------------
// 2. StreamingSttSource (BYOK Deepgram / OpenAI / self-hosted Whisper server)
// ---------------------------------------------------------------------------

export type StreamingSttProvider = "deepgram" | "openai-realtime" | "whisper-server";

export interface StreamingSttOptions {
  /** WebSocket (`ws://` / `wss://`) or HTTP (`http://` / `https://`) STT endpoint URL. */
  endpointUrl: string;
  provider: StreamingSttProvider;
  /** Optional BYOK API key (never logged or persisted by VeloCanvas). */
  apiKey?: string;
  /** Optional chunk interval in ms for HTTP/MediaRecorder upload mode. */
  chunkIntervalMs?: number;
  /** Optional pre-acquired audio stream (otherwise requests microphone). */
  stream?: MediaStream;
  /** Optional default speaker label when the STT server omits diarization. */
  speakerName?: string;
}

/**
 * Captures audio chunks and streams them to a user-configured WebSocket or HTTP
 * Speech-to-Text endpoint (BYOK Deepgram, OpenAI Realtime, or self-hosted Whisper server).
 */
export class StreamingSttSource extends BaseTranscriptSource {
  public readonly kind = "stt-stream" as const;
  private readonly options: StreamingSttOptions;
  private ws: WebSocket | null = null;
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private ownsStream = false;
  private running = false;

  constructor(options: StreamingSttOptions) {
    super();
    this.options = options;
  }

  public async start(): Promise<void> {
    if (this.running) return;
    const url = this.options.endpointUrl.trim();
    if (!url) {
      this.setStatus({
        state: "error",
        code: "stt-missing-url",
        message: "Enter a WebSocket or HTTP STT server URL before starting.",
      });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      this.setStatus({
        state: "error",
        code: "stt-invalid-url",
        message: "STT endpoint URL is invalid.",
      });
      return;
    }

    if (
      parsed.protocol !== "ws:" &&
      parsed.protocol !== "wss:" &&
      parsed.protocol !== "http:" &&
      parsed.protocol !== "https:"
    ) {
      this.setStatus({
        state: "error",
        code: "stt-unsupported-scheme",
        message: "STT endpoint must use wss://, ws://, https://, or http://.",
      });
      return;
    }

    this.setStatus({ state: "starting", message: `Connecting to ${this.options.provider}…` });

    try {
      if (this.options.stream) {
        this.stream = this.options.stream;
        this.ownsStream = false;
      } else if (
        typeof navigator !== "undefined" &&
        typeof navigator.mediaDevices?.getUserMedia === "function"
      ) {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        this.ownsStream = true;
      } else {
        throw new Error("Audio capture is not available in this browser environment.");
      }

      this.running = true;
      if (parsed.protocol === "ws:" || parsed.protocol === "wss:") {
        await this.startWebSocketMode(parsed);
      } else {
        this.startHttpUploadMode(parsed);
      }
    } catch (err) {
      await this.stop();
      this.setStatus({
        state: "error",
        code: "stt-start-failed",
        message: err instanceof Error ? err.message : "Failed to start streaming STT.",
      });
    }
  }

  public async stop(): Promise<void> {
    this.running = false;
    if (this.recorder && this.recorder.state !== "inactive") {
      try {
        this.recorder.stop();
      } catch {
        // Ignore recorder stop errors.
      }
    }
    this.recorder = null;

    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
        this.ws.close(1000, "stopped");
      }
      this.ws = null;
    }

    if (this.ownsStream && this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
    }
    this.stream = null;
    this.ownsStream = false;
    this.setStatus({ state: "stopped", message: "Streaming STT stopped." });
  }

  private async startWebSocketMode(url: URL): Promise<void> {
    const protocols: string[] = [];
    if (this.options.apiKey) {
      if (this.options.provider === "deepgram") {
        protocols.push("token", this.options.apiKey);
      } else if (this.options.provider === "openai-realtime") {
        protocols.push(
          "realtime",
          `openai-insecure-api-key.${this.options.apiKey}`,
          "openai-beta.realtime-v1"
        );
      }
    }

    const ws = protocols.length > 0 ? new WebSocket(url.toString(), protocols) : new WebSocket(url.toString());
    this.ws = ws;

    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error("WebSocket STT connection failed."));
    });

    ws.onmessage = (event) => {
      if (typeof event.data !== "string") return;
      this.handleSttJsonMessage(event.data);
    };

    ws.onclose = () => {
      if (this.running) {
        this.running = false;
        this.setStatus({ state: "stopped", message: "STT WebSocket closed." });
      }
    };

    if (this.stream && typeof MediaRecorder !== "undefined") {
      const mimeType = pickAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(this.stream, { mimeType })
        : new MediaRecorder(this.stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0 && ws.readyState === WebSocket.OPEN) {
          void ev.data.arrayBuffer().then((buf) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(buf);
            }
          });
        }
      };
      recorder.start(this.options.chunkIntervalMs ?? 500);
      this.recorder = recorder;
    }

    this.setStatus({
      state: "listening",
      message: `Streaming audio to ${this.options.provider} (WebSocket)`,
    });
  }

  private startHttpUploadMode(url: URL): void {
    if (!this.stream || typeof MediaRecorder === "undefined") {
      throw new Error("MediaRecorder is not supported in this browser.");
    }

    const mimeType = pickAudioMimeType();
    const recorder = mimeType
      ? new MediaRecorder(this.stream, { mimeType })
      : new MediaRecorder(this.stream);
    this.recorder = recorder;

    recorder.ondataavailable = (ev) => {
      if (!this.running || ev.data.size === 0) return;
      const form = new FormData();
      form.append("file", ev.data, "chunk.webm");
      const headers: Record<string, string> = {};
      if (this.options.apiKey) {
        headers.Authorization = `Bearer ${this.options.apiKey}`;
      }
      void fetch(url.toString(), { method: "POST", headers, body: form })
        .then(async (res) => {
          if (!res.ok) return;
          const body = await res.text();
          this.handleSttJsonMessage(body);
        })
        .catch(() => {
          // Keep recording across transient HTTP chunk drops.
        });
    };

    recorder.start(this.options.chunkIntervalMs ?? 2500);
    this.setStatus({
      state: "listening",
      message: `Streaming audio chunks to ${this.options.provider} (HTTP)`,
    });
  }

  private handleSttJsonMessage(raw: string): void {
    let parsed: Record<string, unknown>;
    try {
      const json: unknown = JSON.parse(raw);
      if (!json || typeof json !== "object") return;
      parsed = json as Record<string, unknown>;
    } catch {
      const trimmed = raw.trim();
      if (trimmed) {
        this.emitChunk({
          id: makeChunkId("stt"),
          speaker: this.options.speakerName ?? "Speaker",
          text: trimmed,
          isFinal: true,
          tsMs: Date.now(),
          source: "stt-stream",
        });
      }
      return;
    }

    // Deepgram shape: { channel: { alternatives: [{ transcript }] }, is_final }
    const channel = parsed.channel as
      | { alternatives?: Array<{ transcript?: string }> }
      | undefined;
    const dgTranscript = channel?.alternatives?.[0]?.transcript?.trim();
    if (dgTranscript) {
      this.emitChunk({
        id: makeChunkId("stt"),
        speaker:
          typeof parsed.speaker === "string"
            ? parsed.speaker
            : (this.options.speakerName ?? "Speaker"),
        text: dgTranscript,
        isFinal: Boolean(parsed.is_final ?? true),
        tsMs: Date.now(),
        source: "stt-stream",
      });
      return;
    }

    // OpenAI Realtime / Whisper server shape: { transcript | text, isFinal?, speaker? }
    const text =
      typeof parsed.transcript === "string"
        ? parsed.transcript.trim()
        : typeof parsed.text === "string"
          ? parsed.text.trim()
          : "";
    if (!text) return;

    this.emitChunk({
      id: makeChunkId("stt"),
      speaker:
        typeof parsed.speaker === "string"
          ? parsed.speaker
          : (this.options.speakerName ?? "Speaker"),
      text,
      isFinal:
        typeof parsed.isFinal === "boolean"
          ? parsed.isFinal
          : parsed.type !== "response.audio_transcript.delta",
      tsMs: Date.now(),
      source: "stt-stream",
    });
  }
}

function pickAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return undefined;
  }
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

// ---------------------------------------------------------------------------
// 3. ExtensionCaptionSource (exact match to apps/caption-extension/src/messages.ts)
// ---------------------------------------------------------------------------

export const CAPTION_BRIDGE_SOURCE = "velocanvas-caption-bridge" as const;
export const CAPTION_BRIDGE_VERSION = 1 as const;
export const CAPTION_BROADCAST_CHANNEL = "velocanvas-captions" as const;
const CAPTION_NONCE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CAPTION_NONCE_LENGTH = 6;
const CAPTION_NONCE_REGEX = /^[A-Z0-9]{6}$/;

/** Generate a cryptographically random 6-char pairing nonce matching the extension alphabet. */
export function generateCaptionPairingNonce(): string {
  const bytes = new Uint8Array(CAPTION_NONCE_LENGTH);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < CAPTION_NONCE_LENGTH; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = "";
  for (let i = 0; i < CAPTION_NONCE_LENGTH; i++) {
    out += CAPTION_NONCE_ALPHABET.charAt((bytes[i] ?? 0) % CAPTION_NONCE_ALPHABET.length);
  }
  return out;
}

export function normalizeCaptionNonce(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, "").toUpperCase();
  return CAPTION_NONCE_REGEX.test(cleaned) ? cleaned : null;
}

function timingSafeNonceEqual(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (i < a.length ? a.charCodeAt(i) : 0) ^ (i < b.length ? b.charCodeAt(i) : 0);
  }
  return diff === 0;
}

export interface ExtensionCaptionSourceOptions {
  /** 6-char pairing nonce shared with the MV3 Chrome extension popup. Auto-generated if omitted. */
  pairingNonce?: string;
  /** Trusted origin for `window.postMessage` verification. Defaults to `window.location.origin`. */
  allowedOrigin?: string;
}

/**
 * Consumes live Google Meet & Microsoft Teams captions bridged by the lightweight
 * VeloCanvas MV3 Chrome Extension (`apps/caption-extension/`).
 * Enforces exact `source`, `version`, `direction`, origin verification, and 6-char nonce matching.
 */
export class ExtensionCaptionSource extends BaseTranscriptSource {
  public readonly kind = "extension-caption" as const;
  private nonce: string;
  private readonly allowedOrigin: string | null;
  private messageHandler: ((ev: MessageEvent) => void) | null = null;
  private channel: BroadcastChannel | null = null;
  private running = false;

  constructor(options?: ExtensionCaptionSourceOptions) {
    super();
    const provided = options?.pairingNonce ? normalizeCaptionNonce(options.pairingNonce) : null;
    this.nonce = provided ?? generateCaptionPairingNonce();
    this.allowedOrigin =
      options?.allowedOrigin ??
      (typeof window !== "undefined" ? window.location.origin : null);
  }

  public getPairingNonce(): string {
    return this.nonce;
  }

  public setPairingNonce(raw: string): string | null {
    const normalized = normalizeCaptionNonce(raw);
    if (!normalized) return null;
    this.nonce = normalized;
    if (this.running) {
      this.sendHandshake();
    }
    this.setStatus({
      ...this.currentStatus,
      pairingNonce: this.nonce,
    });
    return this.nonce;
  }

  public async start(): Promise<void> {
    if (this.running) return;
    this.running = true;

    if (typeof window !== "undefined") {
      this.messageHandler = (event: MessageEvent) => {
        this.handleWindowMessage(event);
      };
      window.addEventListener("message", this.messageHandler);
    }

    if (typeof BroadcastChannel !== "undefined") {
      try {
        this.channel = new BroadcastChannel(CAPTION_BROADCAST_CHANNEL);
        this.channel.onmessage = (event: MessageEvent) => {
          this.handleBridgePayload(event.data);
        };
      } catch {
        this.channel = null;
      }
    }

    this.setStatus({
      state: "starting",
      pairingNonce: this.nonce,
      message: `Waiting for Chrome Caption Bridge handshake (Code: ${this.nonce})`,
    });

    this.sendHandshake();
  }

  public async stop(): Promise<void> {
    this.running = false;
    if (typeof window !== "undefined" && this.messageHandler) {
      window.removeEventListener("message", this.messageHandler);
    }
    this.messageHandler = null;
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
    this.setStatus({
      state: "stopped",
      pairingNonce: this.nonce,
      message: "Caption bridge disconnected.",
    });
  }

  public sendHandshake(): void {
    if (typeof window === "undefined") return;
    const targetOrigin = this.allowedOrigin ?? window.location.origin;
    window.postMessage(
      {
        source: CAPTION_BRIDGE_SOURCE,
        direction: "page-to-extension",
        version: CAPTION_BRIDGE_VERSION,
        type: "HANDSHAKE",
        nonce: this.nonce,
      },
      targetOrigin
    );
  }

  public sendPing(): void {
    if (typeof window === "undefined") return;
    const targetOrigin = this.allowedOrigin ?? window.location.origin;
    window.postMessage(
      {
        source: CAPTION_BRIDGE_SOURCE,
        direction: "page-to-extension",
        version: CAPTION_BRIDGE_VERSION,
        type: "PING",
        nonce: this.nonce,
      },
      targetOrigin
    );
  }

  private handleWindowMessage(event: MessageEvent): void {
    // Reject cross-origin frames and messages not originating from this window context.
    if (this.allowedOrigin && event.origin !== this.allowedOrigin) {
      return;
    }
    if (typeof window !== "undefined" && event.source !== window) {
      return;
    }
    this.handleBridgePayload(event.data);
  }

  private handleBridgePayload(raw: unknown): void {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
    const msg = raw as Record<string, unknown>;

    if (
      msg.source !== CAPTION_BRIDGE_SOURCE ||
      msg.direction !== "extension-to-page" ||
      msg.version !== CAPTION_BRIDGE_VERSION
    ) {
      return;
    }

    const msgNonce = typeof msg.nonce === "string" ? normalizeCaptionNonce(msg.nonce) : null;
    if (!msgNonce || !timingSafeNonceEqual(msgNonce, this.nonce)) {
      return;
    }

    if (msg.type === "HANDSHAKE_ACK") {
      if (msg.ok === true) {
        const platform = normalizePlatform(msg.platform);
        this.setStatus({
          state: msg.paused === true ? "paused" : "paired",
          pairingNonce: this.nonce,
          platform,
          message:
            msg.paused === true
              ? "Extension paired (caption forwarding paused)."
              : `Paired with VeloCanvas Caption Bridge${platform ? ` (${platform})` : ""}.`,
        });
      } else {
        this.setStatus({
          state: "error",
          code: "handshake-rejected",
          pairingNonce: this.nonce,
          message:
            typeof msg.error === "string"
              ? msg.error
              : "Extension rejected pairing code. Check the 6-char code in the popup.",
        });
      }
      return;
    }

    if (msg.type === "STATUS") {
      const platform = normalizePlatform(msg.platform);
      const paused = msg.paused === true;
      const connected = msg.connected === true;
      this.setStatus({
        state: !connected ? "stopped" : paused ? "paused" : "listening",
        pairingNonce: this.nonce,
        platform,
        captionRegionFound: msg.captionRegionFound === true,
        message: paused
          ? "Caption capture paused in extension."
          : connected
            ? `Receiving ${platform ?? "meeting"} captions`
            : "Waiting for active Google Meet / Teams tab.",
      });
      return;
    }

    if (msg.type === "CAPTION_CHUNK") {
      const chunkRaw = msg.chunk as Record<string, unknown> | undefined;
      if (!chunkRaw || typeof chunkRaw !== "object") return;
      const text = typeof chunkRaw.text === "string" ? chunkRaw.text.trim() : "";
      if (!text) return;
      const tsMs =
        typeof chunkRaw.tsMs === "number" && Number.isFinite(chunkRaw.tsMs)
          ? chunkRaw.tsMs
          : Date.now();
      this.emitChunk({
        id: typeof chunkRaw.id === "string" && chunkRaw.id ? chunkRaw.id : makeChunkId("ext"),
        speaker:
          typeof chunkRaw.speaker === "string" && chunkRaw.speaker.trim()
            ? chunkRaw.speaker.trim()
            : "Speaker",
        text,
        isFinal: chunkRaw.isFinal === true,
        tsMs,
        source: "extension-caption",
        platform: normalizePlatform(chunkRaw.platform) ?? "unknown",
      });
    }
  }
}

function normalizePlatform(raw: unknown): CaptionPlatform | null {
  if (raw === "meet" || raw === "teams" || raw === "unknown") return raw;
  return null;
}

// ---------------------------------------------------------------------------
// 4. DryRunSimulatorSource (manual phrase injection + scripted replay)
// ---------------------------------------------------------------------------

/**
 * Deterministic mock transcript source for pre-call dry-run testing without a mic
 * or active meeting.
 */
export class DryRunSimulatorSource extends BaseTranscriptSource {
  public readonly kind = "simulator" as const;
  private running = false;

  public async start(): Promise<void> {
    this.running = true;
    this.setStatus({ state: "listening", message: "Dry-run simulator ready." });
  }

  public async stop(): Promise<void> {
    this.running = false;
    this.setStatus({ state: "stopped", message: "Dry-run simulator stopped." });
  }

  public injectPhrase(
    text: string,
    options?: { speaker?: string; elapsedSec?: number; isFinal?: boolean }
  ): TranscriptChunk | null {
    const cleaned = text.trim();
    if (!cleaned) return null;
    if (!this.running) {
      this.running = true;
      this.setStatus({ state: "listening", message: "Dry-run simulator active." });
    }
    const chunk: TranscriptChunk = {
      id: makeChunkId("sim"),
      speaker: options?.speaker?.trim() || "Prospect (Sim)",
      text: cleaned,
      isFinal: options?.isFinal ?? true,
      tsMs: Date.now(),
      elapsedSec: options?.elapsedSec,
      source: "simulator",
    };
    this.emitChunk(chunk);
    return chunk;
  }
}
