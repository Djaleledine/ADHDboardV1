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
}

export interface DecodedMessage {
  type: MessageType;
  payload: Uint8Array;
}

export function encodeFrame(type: MessageType, payload: Uint8Array = new Uint8Array(0)): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, type);
  encoding.writeVarUint8Array(encoder, payload);
  return encoding.toUint8Array(encoder);
}

export function decodeFrame(data: Uint8Array): DecodedMessage {
  const decoder = decoding.createDecoder(data);
  const type = decoding.readVarUint(decoder) as MessageType;
  const payload = decoding.readVarUint8Array(decoder);
  return { type, payload };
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
