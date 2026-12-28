import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";

export enum MessageType {
  SyncStep1 = 0,
  SyncStep2 = 1,
  SyncUpdate = 2,
  Awareness = 3,
  BlobRequest = 4,
  BlobChunk = 5,
  Ping = 6,
  Pong = 7,
  Signal = 8,
}

export const MAX_SIGNAL_PAYLOAD_BYTES = 64 * 1024;

export interface DecodedMessage {
  type: MessageType;
  payload: Uint8Array;
}

export type SignalKind =
  | "join"
  | "leave"
  | "offer"
  | "answer"
  | "ice"
  | "companion-pair"
  | "companion-focus"
  | "companion-cue-fire"
  | "companion-slide"
  | "companion-laser"
  | "workshop-vote"
  | "workshop-timer"
  | "workshop-bring-all";

export interface SignalEnvelope {
  fromId: string;
  toId: string | "*";
  kind: SignalKind;
  data?: unknown;
}

const VALID_MESSAGE_TYPES: ReadonlySet<number> = new Set<number>([
  MessageType.SyncStep1,
  MessageType.SyncStep2,
  MessageType.SyncUpdate,
  MessageType.Awareness,
  MessageType.BlobRequest,
  MessageType.BlobChunk,
  MessageType.Ping,
  MessageType.Pong,
  MessageType.Signal,
]);

export const VALID_SIGNAL_KINDS: ReadonlySet<string> = new Set<SignalKind>([
  "join",
  "leave",
  "offer",
  "answer",
  "ice",
  "companion-pair",
  "companion-focus",
  "companion-cue-fire",
  "companion-slide",
  "companion-laser",
  "workshop-vote",
  "workshop-timer",
  "workshop-bring-all",
]);

export function encodeFrame(type: MessageType, payload: Uint8Array = new Uint8Array(0)): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, type);
  encoding.writeVarUint8Array(encoder, payload);
  return encoding.toUint8Array(encoder);
}

export function decodeFrame(data: Uint8Array): DecodedMessage {
  if (!(data instanceof Uint8Array) || data.byteLength === 0) {
    throw new Error("Invalid frame: empty payload");
  }
  const decoder = decoding.createDecoder(data);
  const rawType = decoding.readVarUint(decoder);
  if (!VALID_MESSAGE_TYPES.has(rawType)) {
    throw new Error(`Invalid frame: unknown message type ${rawType}`);
  }
  if (!decoding.hasContent(decoder)) {
    throw new Error("Invalid frame: missing payload length");
  }
  const payloadLength = decoding.readVarUint(decoder);
  const remaining = data.byteLength - decoder.pos;
  if (!Number.isSafeInteger(payloadLength) || payloadLength < 0 || payloadLength > remaining) {
    throw new Error(
      `Invalid frame: declared payload length ${payloadLength} exceeds remaining ${remaining} bytes`
    );
  }
  const payload = decoding.readUint8Array(decoder, payloadLength);
  if (decoding.hasContent(decoder)) {
    throw new Error("Invalid frame: unexpected trailing bytes");
  }
  return { type: rawType as MessageType, payload };
}

export function encodeSignal(msg: SignalEnvelope): Uint8Array {
  if (!msg.fromId || !msg.toId) {
    throw new Error("Invalid signal: fromId and toId are required");
  }
  if (!VALID_SIGNAL_KINDS.has(msg.kind)) {
    throw new Error(`Invalid signal kind: ${String(msg.kind)}`);
  }
  const json = JSON.stringify({
    fromId: msg.fromId,
    toId: msg.toId,
    kind: msg.kind,
    ...(msg.data !== undefined ? { data: msg.data } : {}),
  });
  const encoded = new TextEncoder().encode(json);
  if (encoded.byteLength > MAX_SIGNAL_PAYLOAD_BYTES) {
    throw new Error(
      `Invalid signal: payload exceeds ${MAX_SIGNAL_PAYLOAD_BYTES} bytes`
    );
  }
  return encoded;
}

export function decodeSignal(payload: Uint8Array): SignalEnvelope {
  if (!(payload instanceof Uint8Array) || payload.byteLength === 0) {
    throw new Error("Invalid signal: empty payload");
  }
  if (payload.byteLength > MAX_SIGNAL_PAYLOAD_BYTES) {
    throw new Error(
      `Invalid signal: payload exceeds ${MAX_SIGNAL_PAYLOAD_BYTES} bytes`
    );
  }
  const text = new TextDecoder("utf-8", { fatal: true }).decode(payload);
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid signal: expected JSON object");
  }
  const obj = parsed as Record<string, unknown>;
  if (typeof obj.fromId !== "string" || obj.fromId.length === 0) {
    throw new Error("Invalid signal: missing fromId");
  }
  if (typeof obj.toId !== "string" || obj.toId.length === 0) {
    throw new Error("Invalid signal: missing toId");
  }
  if (typeof obj.kind !== "string" || !VALID_SIGNAL_KINDS.has(obj.kind)) {
    throw new Error(`Invalid signal: unsupported kind ${String(obj.kind)}`);
  }
  return {
    fromId: obj.fromId,
    toId: obj.toId,
    kind: obj.kind as SignalKind,
    ...(obj.data !== undefined ? { data: obj.data } : {}),
  };
}

export interface BlobChunkPayload {
  hash: string;
  mimeType: string;
  chunkIndex: number;
  totalChunks: number;
  data: Uint8Array;
}

export function encodeBlobRequest(hash: string): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarString(encoder, hash);
  return encodeFrame(MessageType.BlobRequest, encoding.toUint8Array(encoder));
}

export function decodeBlobRequest(payload: Uint8Array): string {
  const decoder = decoding.createDecoder(payload);
  return decoding.readVarString(decoder);
}

export function encodeBlobChunk(chunk: BlobChunkPayload): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarString(encoder, chunk.hash);
  encoding.writeVarString(encoder, chunk.mimeType);
  encoding.writeVarUint(encoder, chunk.chunkIndex);
  encoding.writeVarUint(encoder, chunk.totalChunks);
  encoding.writeVarUint8Array(encoder, chunk.data);
  return encodeFrame(MessageType.BlobChunk, encoding.toUint8Array(encoder));
}

export function decodeBlobChunk(payload: Uint8Array): BlobChunkPayload {
  const decoder = decoding.createDecoder(payload);
  const hash = decoding.readVarString(decoder);
  const mimeType = decoding.readVarString(decoder);
  const chunkIndex = decoding.readVarUint(decoder);
  const totalChunks = decoding.readVarUint(decoder);
  const data = decoding.readVarUint8Array(decoder);
  return { hash, mimeType, chunkIndex, totalChunks, data };
}
