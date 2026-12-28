import crypto from "node:crypto";
import { createReadStream, createWriteStream, type ReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

export const ALLOWED_BLOB_MIME_TYPES: ReadonlySet<string> = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "video/mp4",
  "video/webm",
  "audio/webm",
]);

export const DEFAULT_MAX_BLOB_BYTES = 50 * 1024 * 1024;
export const DEFAULT_MAX_CONCURRENT_UPLOADS = 8;

export interface DiskBlobMeta {
  hash: string;
  mimeType: string;
  fileName: string;
  size: number;
  boardIds?: string[];
  createdAt?: number;
}

export class BlobValidationError extends Error {
  public readonly status: 400 | 403 | 404 | 413 | 415 | 429;

  constructor(message: string, status: 400 | 403 | 404 | 413 | 415 | 429) {
    super(message);
    this.name = "BlobValidationError";
    this.status = status;
  }
}

/**
 * Strips path separators, quotes, CR/LF, and control characters for safe Content-Disposition headers.
 */
export function sanitizeFileName(raw: string): string {
  // eslint-disable-next-line no-control-regex
  const noCtl = raw.replace(/[\r\n\0-\x1f\x7f]+/g, "_");
  const withoutDirs = noCtl.replace(/^.*[/\\]/, "");
  const cleaned = withoutDirs
    .replace(/["\\;/]+/g, "_")
    .replace(/\s+/g, " ")
    .replace(/^\.+$/, "")
    .trim();
  const base = cleaned || "attachment";
  return base.slice(0, 180);
}

/**
 * Sniffs actual binary magic bytes and maps strictly to ALLOWED_BLOB_MIME_TYPES.
 * Rejects HTML, SVG, scripts, executables, and unknown formats by returning null.
 */
export function detectMimeFromMagicBytes(header: Buffer, declaredMime?: string): string | null {
  if (header.byteLength < 4) return null;

  // Reject XML/HTML/SVG signatures explicitly before checking binary formats
  const normalizedDeclared = declaredMime?.split(";")[0]?.trim().toLowerCase() ?? "";

  // %PDF-
  if (
    header.byteLength >= 5 &&
    header[0] === 0x25 &&
    header[1] === 0x50 &&
    header[2] === 0x44 &&
    header[3] === 0x46 &&
    header[4] === 0x2d
  ) {
    return "application/pdf";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    header.byteLength >= 8 &&
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47 &&
    header[4] === 0x0d &&
    header[5] === 0x0a &&
    header[6] === 0x1a &&
    header[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    return "image/jpeg";
  }

  // WebP: RIFF....WEBP
  if (
    header.byteLength >= 12 &&
    header[0] === 0x52 &&
    header[1] === 0x49 &&
    header[2] === 0x46 &&
    header[3] === 0x46 &&
    header[8] === 0x57 &&
    header[9] === 0x45 &&
    header[10] === 0x42 &&
    header[11] === 0x50
  ) {
    return "image/webp";
  }

  // MP4 / ISO BMFF: ....ftyp
  if (
    header.byteLength >= 8 &&
    header[4] === 0x66 &&
    header[5] === 0x74 &&
    header[6] === 0x79 &&
    header[7] === 0x70
  ) {
    return "video/mp4";
  }

  // WebM / EBML: 1A 45 DF A3
  if (header[0] === 0x1a && header[1] === 0x45 && header[2] === 0xdf && header[3] === 0xa3) {
    return normalizedDeclared === "audio/webm" ? "audio/webm" : "video/webm";
  }

  return null;
}

export interface DiskBlobStoreOptions {
  maxConcurrentUploads?: number;
  maxBlobBytes?: number;
}

/**
 * Streaming, content-addressed binary blob store on disk.
 * - Zero full-file RAM buffering: streams chunks directly to `.tmp.<uuid>` while hashing.
 * - Verifies binary magic bytes against ALLOWED_BLOB_MIME_TYPES mid-stream.
 * - Enforces upload concurrency cap and board-scoped access control.
 * - Unlinks `.tmp.<uuid>` on any mismatch, oversize, abort, or I/O error.
 */
export class DiskBlobStore {
  private readonly blobsDir: string;
  private readonly maxConcurrentUploads: number;
  private readonly maxBlobBytes: number;
  private activeUploads = 0;

  constructor(dataDir: string, options: DiskBlobStoreOptions = {}) {
    this.blobsDir = path.join(dataDir, "blobs");
    this.maxConcurrentUploads = Math.max(
      1,
      options.maxConcurrentUploads ?? Number(process.env.MAX_CONCURRENT_UPLOADS ?? DEFAULT_MAX_CONCURRENT_UPLOADS)
    );
    this.maxBlobBytes = Math.max(1, options.maxBlobBytes ?? DEFAULT_MAX_BLOB_BYTES);
  }

  public async init(): Promise<void> {
    await fs.mkdir(this.blobsDir, { recursive: true });
  }

  public isValidHash(hash: string): boolean {
    return /^[a-f0-9]{64}$/i.test(hash);
  }

  public getActiveUploads(): number {
    return this.activeUploads;
  }

  private async readMeta(lowerHash: string): Promise<DiskBlobMeta | null> {
    try {
      const raw = await fs.readFile(path.join(this.blobsDir, `${lowerHash}.json`), "utf8");
      return JSON.parse(raw) as DiskBlobMeta;
    } catch {
      return null;
    }
  }

  private async writeMetaAtomic(lowerHash: string, meta: DiskBlobMeta): Promise<void> {
    const metaPath = path.join(this.blobsDir, `${lowerHash}.json`);
    const metaTmp = path.join(this.blobsDir, `${lowerHash}.meta.tmp.${crypto.randomUUID()}`);
    try {
      await fs.writeFile(metaTmp, JSON.stringify(meta), "utf8");
      await fs.rename(metaTmp, metaPath);
    } catch (err) {
      await fs.unlink(metaTmp).catch(() => undefined);
      throw err;
    }
  }

  public async putStream(
    expectedHash: string,
    stream: NodeJS.ReadableStream,
    declaredMime: string,
    fileName: string,
    maxBytes = this.maxBlobBytes,
    boardId?: string
  ): Promise<DiskBlobMeta> {
    if (!this.isValidHash(expectedHash)) {
      throw new BlobValidationError("Invalid SHA-256 blob hash", 400);
    }
    if (this.activeUploads >= this.maxConcurrentUploads) {
      throw new BlobValidationError("Too many concurrent blob uploads", 429);
    }

    const lower = expectedHash.toLowerCase();
    const safeName = sanitizeFileName(fileName || lower);
    const binPath = path.join(this.blobsDir, `${lower}.bin`);
    const tmpPath = path.join(this.blobsDir, `${lower}.tmp.${crypto.randomUUID()}`);
    const hasher = crypto.createHash("sha256");

    this.activeUploads += 1;
    const writeStream = createWriteStream(tmpPath, { flags: "wx" });
    let writeStreamClosed = false;
    let writeStreamError: Error | null = null;
    writeStream.on("error", (err) => {
      writeStreamError = err;
    });

    const closeWriteStream = (): Promise<void> =>
      new Promise((resolve, reject) => {
        if (writeStreamError) {
          reject(writeStreamError);
          return;
        }
        if (writeStreamClosed) {
          resolve();
          return;
        }
        writeStreamClosed = true;
        const onError = (err: Error) => {
          reject(err);
        };
        writeStream.once("error", onError);
        writeStream.end(() => {
          writeStream.removeListener("error", onError);
          if (writeStreamError) {
            reject(writeStreamError);
          } else {
            resolve();
          }
        });
      });

    const abortWriteStream = (): Promise<void> =>
      new Promise((resolve) => {
        if (writeStreamClosed) {
          resolve();
          return;
        }
        writeStreamClosed = true;
        writeStream.once("close", () => resolve());
        writeStream.destroy();
      });

    let committed = false;
    try {
      let total = 0;
      const headerParts: Buffer[] = [];
      let headerBytes = 0;
      let detectedMime: string | null = null;

      for await (const rawChunk of stream) {
        if (writeStreamError) {
          throw writeStreamError;
        }
        const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
        total += chunk.byteLength;
        if (total > maxBytes) {
          throw new BlobValidationError(`Blob exceeds max allowed size (${maxBytes} bytes)`, 413);
        }

        if (headerBytes < 64) {
          const needed = 64 - headerBytes;
          headerParts.push(chunk.subarray(0, needed));
          headerBytes += Math.min(needed, chunk.byteLength);
          if (headerBytes >= 12 && !detectedMime) {
            const probe = Buffer.concat(headerParts, headerBytes);
            detectedMime = detectMimeFromMagicBytes(probe, declaredMime);
            if (!detectedMime || !ALLOWED_BLOB_MIME_TYPES.has(detectedMime)) {
              throw new BlobValidationError("Unsupported or disallowed file type", 415);
            }
          }
        }

        hasher.update(chunk);
        const canContinue = writeStream.write(chunk);
        if (!canContinue) {
          await new Promise<void>((resolve, reject) => {
            const onDrain = () => {
              writeStream.removeListener("error", onErr);
              resolve();
            };
            const onErr = (err: Error) => {
              writeStream.removeListener("drain", onDrain);
              reject(err);
            };
            writeStream.once("drain", onDrain);
            writeStream.once("error", onErr);
          });
        }
      }

      if (total === 0) {
        throw new BlobValidationError("Empty blob payload", 400);
      }

      if (!detectedMime) {
        const probe = Buffer.concat(headerParts, headerBytes);
        detectedMime = detectMimeFromMagicBytes(probe, declaredMime);
      }
      if (!detectedMime || !ALLOWED_BLOB_MIME_TYPES.has(detectedMime)) {
        throw new BlobValidationError("Unsupported or disallowed file type", 415);
      }

      const actualHash = hasher.digest("hex");
      if (actualHash !== lower) {
        throw new BlobValidationError(`SHA-256 mismatch: expected ${lower}, got ${actualHash}`, 400);
      }

      await closeWriteStream();
      await fs.rename(tmpPath, binPath);
      committed = true;

      const existingMeta = await this.readMeta(lower);
      const boardSet = new Set<string>(existingMeta?.boardIds ?? []);
      if (boardId) {
        boardSet.add(boardId);
      }

      const meta: DiskBlobMeta = {
        hash: lower,
        mimeType: detectedMime,
        fileName: safeName,
        size: total,
        boardIds: boardSet.size > 0 ? Array.from(boardSet) : undefined,
        createdAt: existingMeta?.createdAt ?? Date.now(),
      };
      await this.writeMetaAtomic(lower, meta);
      return meta;
    } finally {
      this.activeUploads -= 1;
      if (!committed) {
        await abortWriteStream();
        await fs.unlink(tmpPath).catch(() => undefined);
      }
    }
  }

  public async put(
    hash: string,
    data: Buffer,
    mimeType: string,
    fileName: string,
    maxBytes = this.maxBlobBytes,
    boardId?: string
  ): Promise<DiskBlobMeta> {
    return this.putStream(hash, Readable.from([data]), mimeType, fileName, maxBytes, boardId);
  }

  public async getStream(
    hash: string,
    boardId?: string
  ): Promise<{ meta: DiskBlobMeta; stream: ReadStream } | null> {
    if (!this.isValidHash(hash)) return null;
    const lower = hash.toLowerCase();
    const meta = await this.readMeta(lower);
    if (!meta) return null;

    if (boardId && meta.boardIds && meta.boardIds.length > 0 && !meta.boardIds.includes(boardId)) {
      return null;
    }

    const binPath = path.join(this.blobsDir, `${lower}.bin`);
    try {
      await fs.access(binPath);
    } catch {
      return null;
    }

    return { meta, stream: createReadStream(binPath) };
  }

  public async get(hash: string, boardId?: string): Promise<{ meta: DiskBlobMeta; data: Buffer } | null> {
    const record = await this.getStream(hash, boardId);
    if (!record) return null;
    const chunks: Buffer[] = [];
    for await (const chunk of record.stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return { meta: record.meta, data: Buffer.concat(chunks) };
  }

  public async healthCheck(): Promise<boolean> {
    try {
      const probe = path.join(this.blobsDir, `.health.${crypto.randomUUID()}`);
      await fs.writeFile(probe, "ok");
      await fs.unlink(probe);
      return true;
    } catch {
      return false;
    }
  }
}
