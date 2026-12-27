import type { CaptionPlatform, TranscriptChunk } from "./deduplicator";

export const BRIDGE_SOURCE = "velocanvas-caption-bridge" as const;
export const BRIDGE_PROTOCOL_VERSION = 1 as const;
export const BROADCAST_CHANNEL_NAME = "velocanvas-captions" as const;
export const EXTENSION_VERSION = "1.0.0" as const;
export const DEFAULT_BRIDGE_ORIGIN = "http://localhost:3000" as const;
export const DYNAMIC_BRIDGE_SCRIPT_ID = "velocanvas-custom-bridge" as const;

export const MEETING_ORIGINS = [
  "https://meet.google.com",
  "https://teams.microsoft.com",
  "https://teams.live.com",
] as const;

/** Unambiguous uppercase alphanumeric alphabet (omits 0/O and 1/I/L). */
export const NONCE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const NONCE_LENGTH = 6;
export const NONCE_REGEX = /^[A-Z0-9]{6}$/;

export const STORAGE_KEYS = {
  pairingNonce: "pairingNonce",
  bridgeOrigin: "bridgeOrigin",
  paused: "paused",
  meetings: "activeMeetings",
  pairedTab: "pairedTab",
  chunksForwarded: "chunksForwarded",
  lastChunkAtMs: "lastChunkAtMs",
} as const;

export interface ActiveMeetingInfo {
  tabId: number;
  platform: CaptionPlatform;
  captionRegionFound: boolean;
  updatedAtMs: number;
}

export interface PairedTabInfo {
  tabId: number;
  origin: string;
  pairedAtMs: number;
}

export interface ExtensionState {
  pairingNonce: string;
  bridgeOrigin: string;
  paused: boolean;
  connected: boolean;
  pairedOrigin: string | null;
  activePlatform: CaptionPlatform | null;
  captionRegionFound: boolean;
  chunksForwarded: number;
  lastChunkAtMs: number | null;
}

/** Messages sent from window page (VeloCanvas app) -> content-velocanvas. */
export type PageToExtensionMessage =
  | {
      source: typeof BRIDGE_SOURCE;
      direction: "page-to-extension";
      version: typeof BRIDGE_PROTOCOL_VERSION;
      type: "HANDSHAKE";
      nonce: string;
    }
  | {
      source: typeof BRIDGE_SOURCE;
      direction: "page-to-extension";
      version: typeof BRIDGE_PROTOCOL_VERSION;
      type: "PING";
      nonce: string;
    };

/** Messages sent from content-velocanvas -> window page (VeloCanvas app). */
export type ExtensionToPageMessage =
  | {
      source: typeof BRIDGE_SOURCE;
      direction: "extension-to-page";
      version: typeof BRIDGE_PROTOCOL_VERSION;
      type: "HANDSHAKE_ACK";
      ok: boolean;
      nonce: string;
      extensionVersion: string;
      platform: CaptionPlatform | null;
      paused: boolean;
      error?: string;
    }
  | {
      source: typeof BRIDGE_SOURCE;
      direction: "extension-to-page";
      version: typeof BRIDGE_PROTOCOL_VERSION;
      type: "CAPTION_CHUNK";
      nonce: string;
      chunk: TranscriptChunk;
    }
  | {
      source: typeof BRIDGE_SOURCE;
      direction: "extension-to-page";
      version: typeof BRIDGE_PROTOCOL_VERSION;
      type: "STATUS";
      nonce: string;
      connected: boolean;
      paused: boolean;
      platform: CaptionPlatform | null;
      captionRegionFound: boolean;
      tsMs: number;
    };

/** Messages routed internally via chrome.runtime / chrome.tabs. */
export type RuntimeMessage =
  | {
      type: "CAPTION_CHUNK";
      chunk: TranscriptChunk;
    }
  | {
      type: "MEETING_STATUS";
      platform: CaptionPlatform;
      active: boolean;
      captionRegionFound: boolean;
      tsMs: number;
    }
  | {
      type: "VC_TAB_HELLO";
      origin: string;
    }
  | {
      type: "VC_VERIFY_NONCE";
      origin: string;
      nonce: string;
    }
  | {
      type: "VC_DELIVER_CHUNK";
      nonce: string;
      origin: string;
      chunk: TranscriptChunk;
    }
  | {
      type: "VC_DELIVER_STATUS";
      nonce: string;
      origin: string;
      connected: boolean;
      paused: boolean;
      platform: CaptionPlatform | null;
      captionRegionFound: boolean;
      tsMs: number;
    }
  | {
      type: "POPUP_GET_STATE";
    }
  | {
      type: "POPUP_SET_NONCE";
      nonce: string;
    }
  | {
      type: "POPUP_CLEAR_PAIRING";
    }
  | {
      type: "POPUP_SET_PAUSED";
      paused: boolean;
    }
  | {
      type: "POPUP_SET_BRIDGE_ORIGIN";
      origin: string;
    };

export interface RuntimeActionResult {
  ok: boolean;
  state?: ExtensionState;
  error?: string;
}

export interface HandshakeVerifyResult {
  ok: boolean;
  platform: CaptionPlatform | null;
  paused: boolean;
  error?: string;
}

/** Normalize user-entered pairing code to 6 uppercase alphanumeric chars, or null if invalid. */
export function normalizeNonce(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, "").toUpperCase();
  if (!NONCE_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

/** Generate a cryptographically random 6-char pairing nonce. */
export function generateNonce(): string {
  const bytes = new Uint8Array(NONCE_LENGTH);
  globalThis.crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < NONCE_LENGTH; i++) {
    const byte = bytes[i] ?? 0;
    out += NONCE_ALPHABET.charAt(byte % NONCE_ALPHABET.length);
  }
  return out;
}

/** Constant-time string comparison to avoid timing side channels on pairing nonces. */
export function timingSafeEqualString(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

/**
 * Validate and normalize a VeloCanvas bridge origin.
 * Allows HTTPS anywhere and HTTP only for loopback hosts (localhost / 127.0.0.1).
 */
export function normalizeBridgeOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.username || parsed.password) {
    return null;
  }

  const isLoopback =
    parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLoopback)) {
    return null;
  }

  return parsed.origin;
}

/** Convert a normalized origin (e.g. "http://localhost:3000") to a Chrome match pattern. */
export function originToMatchPattern(origin: string): string | null {
  const normalized = normalizeBridgeOrigin(origin);
  if (!normalized) {
    return null;
  }
  const parsed = new URL(normalized);
  // Chrome match patterns ignore explicit ports when matching hostnames.
  return `${parsed.protocol}//${parsed.hostname}/*`;
}

/** Check whether a URL or origin belongs to a supported meeting platform. */
export function isMeetingOrigin(urlOrOrigin: string): boolean {
  try {
    const origin = new URL(urlOrOrigin).origin;
    return (MEETING_ORIGINS as readonly string[]).includes(origin);
  } catch {
    return false;
  }
}

/** Narrow an unknown window message payload into a valid PageToExtensionMessage. */
export function isPageToExtensionMessage(data: unknown): data is PageToExtensionMessage {
  if (!data || typeof data !== "object") {
    return false;
  }
  const rec = data as Record<string, unknown>;
  if (
    rec.source !== BRIDGE_SOURCE ||
    rec.direction !== "page-to-extension" ||
    rec.version !== BRIDGE_PROTOCOL_VERSION
  ) {
    return false;
  }
  if (typeof rec.nonce !== "string" || !normalizeNonce(rec.nonce)) {
    return false;
  }
  return rec.type === "HANDSHAKE" || rec.type === "PING";
}

/** Determine whether a transcript chunk object has the required runtime shape. */
export function isValidTranscriptChunk(raw: unknown): raw is TranscriptChunk {
  if (!raw || typeof raw !== "object") {
    return false;
  }
  const rec = raw as Record<string, unknown>;
  return (
    typeof rec.id === "string" &&
    typeof rec.seq === "number" &&
    Number.isFinite(rec.seq) &&
    rec.seq >= 1 &&
    typeof rec.speaker === "string" &&
    typeof rec.text === "string" &&
    typeof rec.fullText === "string" &&
    typeof rec.isFinal === "boolean" &&
    typeof rec.tsMs === "number" &&
    Number.isFinite(rec.tsMs) &&
    (rec.platform === "meet" || rec.platform === "teams" || rec.platform === "unknown")
  );
}
