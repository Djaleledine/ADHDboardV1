import crypto from "node:crypto";
import {
  ALLOWED_BLOB_MIME_TYPES,
  BlobValidationError,
  DEFAULT_MAX_BLOB_BYTES,
  detectMimeFromMagicBytes,
  sanitizeFileName,
} from "./blob-store.js";

export interface S3BlobMeta {
  hash: string;
  boardId: string;
  storageKey: string;
  mimeType: string;
  fileName: string;
  size: number;
  verified: boolean;
}

export interface S3BlobObjectRecord {
  Body?: AsyncIterable<Uint8Array | Buffer> | NodeJS.ReadableStream;
  ContentType?: string;
  ContentLength?: number;
}

export interface S3BackendAdapter {
  presignPut(params: {
    bucket: string;
    key: string;
    contentType: string;
    contentLength: number;
    expiresInSec: number;
  }): Promise<string>;
  presignGet(params: {
    bucket: string;
    key: string;
    responseContentType: string;
    responseContentDisposition: string;
    expiresInSec: number;
  }): Promise<string>;
  getObjectStream(bucket: string, key: string): Promise<S3BlobObjectRecord | null>;
  headObject(bucket: string, key: string): Promise<{ contentType?: string; contentLength?: number } | null>;
  deleteObject(bucket: string, key: string): Promise<void>;
  healthCheck(bucket: string): Promise<boolean>;
}

export interface S3BlobStoreConfig {
  bucket: string;
  region?: string;
  endpoint?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  forcePathStyle?: boolean;
  maxBlobBytes?: number;
  presignExpiresInSec?: number;
}

/**
 * S3 / Cloudflare R2 / MinIO content-addressed, board-scoped blob store.
 * - Uses dynamic imports for `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner`
 *   so M1 disk deployments start cleanly with zero AWS SDK runtime dependency.
 * - Streams objects through SHA-256 + magic-byte MIME verification without full-file buffering.
 * - Deletes invalid/oversize/poisoned objects immediately on verification failure.
 */
export class S3BlobStore {
  private readonly bucket: string;
  private readonly maxBlobBytes: number;
  private readonly presignExpiresInSec: number;
  private readonly adapter: S3BackendAdapter;

  constructor(
    adapter: S3BackendAdapter,
    options: { bucket: string; maxBlobBytes?: number; presignExpiresInSec?: number }
  ) {
    this.adapter = adapter;
    this.bucket = options.bucket;
    this.maxBlobBytes = Math.max(1, options.maxBlobBytes ?? DEFAULT_MAX_BLOB_BYTES);
    this.presignExpiresInSec = Math.max(30, Math.min(3600, options.presignExpiresInSec ?? 300));
  }

  public static buildStorageKey(boardId: string, sha256: string): string {
    const boardScope = crypto.createHash("sha256").update(boardId, "utf8").digest("hex").slice(0, 24);
    return `boards/${boardScope}/${sha256.toLowerCase()}`;
  }

  public static async fromConfig(config: S3BlobStoreConfig): Promise<S3BlobStore> {
    if (!config.bucket) {
      throw new Error("S3_BUCKET is required for S3BlobStore");
    }

    const s3ModuleName = "@aws-sdk/client-s3";
    const presignerModuleName = "@aws-sdk/s3-request-presigner";
    const [s3Mod, presignerMod] = (await Promise.all([
      import(s3ModuleName),
      import(presignerModuleName),
    ])) as [
      {
        S3Client: new (cfg: Record<string, unknown>) => { send(cmd: unknown): Promise<unknown> };
        PutObjectCommand: new (input: Record<string, unknown>) => unknown;
        GetObjectCommand: new (input: Record<string, unknown>) => unknown;
        HeadObjectCommand: new (input: Record<string, unknown>) => unknown;
        DeleteObjectCommand: new (input: Record<string, unknown>) => unknown;
        HeadBucketCommand: new (input: Record<string, unknown>) => unknown;
      },
      {
        getSignedUrl: (
          client: unknown,
          command: unknown,
          options: { expiresIn: number }
        ) => Promise<string>;
      },
    ];

    const clientConfig: Record<string, unknown> = {
      region: config.region ?? process.env.S3_REGION ?? "auto",
      forcePathStyle: config.forcePathStyle ?? process.env.S3_FORCE_PATH_STYLE === "true",
    };
    if (config.endpoint) {
      clientConfig.endpoint = config.endpoint;
    }
    if (config.accessKeyId && config.secretAccessKey) {
      clientConfig.credentials = {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      };
    }

    const client = new s3Mod.S3Client(clientConfig);

    const adapter: S3BackendAdapter = {
      async presignPut({ bucket, key, contentType, contentLength, expiresInSec }) {
        const cmd = new s3Mod.PutObjectCommand({
          Bucket: bucket,
          Key: key,
          ContentType: contentType,
          ContentLength: contentLength,
        });
        return presignerMod.getSignedUrl(client, cmd, { expiresIn: expiresInSec });
      },
      async presignGet({ bucket, key, responseContentType, responseContentDisposition, expiresInSec }) {
        const cmd = new s3Mod.GetObjectCommand({
          Bucket: bucket,
          Key: key,
          ResponseContentType: responseContentType,
          ResponseContentDisposition: responseContentDisposition,
        });
        return presignerMod.getSignedUrl(client, cmd, { expiresIn: expiresInSec });
      },
      async getObjectStream(bucket, key) {
        try {
          const out = (await client.send(new s3Mod.GetObjectCommand({ Bucket: bucket, Key: key }))) as S3BlobObjectRecord;
          return out ?? null;
        } catch (err) {
          const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
          if (status === 404 || (err as { name?: string }).name === "NoSuchKey") {
            return null;
          }
          throw err;
        }
      },
      async headObject(bucket, key) {
        try {
          const out = (await client.send(new s3Mod.HeadObjectCommand({ Bucket: bucket, Key: key }))) as {
            ContentType?: string;
            ContentLength?: number;
          };
          return {
            contentType: out.ContentType,
            contentLength: out.ContentLength,
          };
        } catch (err) {
          const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
          if (status === 404 || (err as { name?: string }).name === "NotFound") {
            return null;
          }
          throw err;
        }
      },
      async deleteObject(bucket, key) {
        await client.send(new s3Mod.DeleteObjectCommand({ Bucket: bucket, Key: key }));
      },
      async healthCheck(bucket) {
        try {
          await client.send(new s3Mod.HeadBucketCommand({ Bucket: bucket }));
          return true;
        } catch {
          return false;
        }
      },
    };

    return new S3BlobStore(adapter, {
      bucket: config.bucket,
      maxBlobBytes: config.maxBlobBytes,
    });
  }

  private assertValidHash(sha256: string): string {
    if (!/^[a-f0-9]{64}$/i.test(sha256)) {
      throw new BlobValidationError("Invalid SHA-256 blob hash", 400);
    }
    return sha256.toLowerCase();
  }

  public async presignUpload(
    boardId: string,
    sha256: string,
    mimeType: string,
    byteSize: number
  ): Promise<{ uploadUrl: string; storageKey: string; expiresInSec: number }> {
    const lowerHash = this.assertValidHash(sha256);
    const normalizedMime = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
    if (!ALLOWED_BLOB_MIME_TYPES.has(normalizedMime)) {
      throw new BlobValidationError(`Disallowed MIME type: ${normalizedMime}`, 415);
    }
    if (!Number.isFinite(byteSize) || byteSize <= 0) {
      throw new BlobValidationError("Invalid blob byteSize", 400);
    }
    if (byteSize > this.maxBlobBytes) {
      throw new BlobValidationError(`Blob exceeds max allowed size (${this.maxBlobBytes} bytes)`, 413);
    }

    const storageKey = S3BlobStore.buildStorageKey(boardId, lowerHash);
    const uploadUrl = await this.adapter.presignPut({
      bucket: this.bucket,
      key: storageKey,
      contentType: normalizedMime,
      contentLength: byteSize,
      expiresInSec: this.presignExpiresInSec,
    });

    return {
      uploadUrl,
      storageKey,
      expiresInSec: this.presignExpiresInSec,
    };
  }

  public async verifyAndFinalize(
    boardId: string,
    sha256: string,
    declaredMime?: string,
    fileName?: string
  ): Promise<S3BlobMeta> {
    const lowerHash = this.assertValidHash(sha256);
    const storageKey = S3BlobStore.buildStorageKey(boardId, lowerHash);
    const obj = await this.adapter.getObjectStream(this.bucket, storageKey);
    if (!obj || !obj.Body) {
      throw new BlobValidationError("Uploaded blob object not found", 404);
    }

    const hasher = crypto.createHash("sha256");
    const headerParts: Buffer[] = [];
    let headerBytes = 0;
    let total = 0;
    let detectedMime: string | null = null;
    const effectiveDeclared = declaredMime ?? obj.ContentType;

    try {
      for await (const rawChunk of obj.Body as AsyncIterable<Uint8Array | Buffer>) {
        const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
        total += chunk.byteLength;
        if (total > this.maxBlobBytes) {
          throw new BlobValidationError(`Blob exceeds max allowed size (${this.maxBlobBytes} bytes)`, 413);
        }

        if (headerBytes < 64) {
          const needed = 64 - headerBytes;
          headerParts.push(chunk.subarray(0, needed));
          headerBytes += Math.min(needed, chunk.byteLength);
          if (headerBytes >= 12 && !detectedMime) {
            detectedMime = detectMimeFromMagicBytes(
              Buffer.concat(headerParts, headerBytes),
              effectiveDeclared
            );
            if (!detectedMime || !ALLOWED_BLOB_MIME_TYPES.has(detectedMime)) {
              throw new BlobValidationError("Unsupported or disallowed file type", 415);
            }
          }
        }

        hasher.update(chunk);
      }

      if (total === 0) {
        throw new BlobValidationError("Empty blob payload", 400);
      }
      if (!detectedMime) {
        detectedMime = detectMimeFromMagicBytes(
          Buffer.concat(headerParts, headerBytes),
          effectiveDeclared
        );
      }
      if (!detectedMime || !ALLOWED_BLOB_MIME_TYPES.has(detectedMime)) {
        throw new BlobValidationError("Unsupported or disallowed file type", 415);
      }

      const actualHash = hasher.digest("hex");
      if (actualHash !== lowerHash) {
        throw new BlobValidationError(`SHA-256 mismatch: expected ${lowerHash}, got ${actualHash}`, 400);
      }

      return {
        hash: lowerHash,
        boardId,
        storageKey,
        mimeType: detectedMime,
        fileName: sanitizeFileName(fileName ?? lowerHash),
        size: total,
        verified: true,
      };
    } catch (err) {
      await this.adapter.deleteObject(this.bucket, storageKey).catch(() => undefined);
      throw err;
    }
  }

  public async presignDownload(boardId: string, sha256: string, fileName: string): Promise<string | null> {
    const lowerHash = this.assertValidHash(sha256);
    const storageKey = S3BlobStore.buildStorageKey(boardId, lowerHash);
    const head = await this.adapter.headObject(this.bucket, storageKey);
    if (!head) return null;

    const safeMime =
      head.contentType && ALLOWED_BLOB_MIME_TYPES.has(head.contentType.split(";")[0]?.trim().toLowerCase() ?? "")
        ? head.contentType
        : "application/octet-stream";

    return this.adapter.presignGet({
      bucket: this.bucket,
      key: storageKey,
      responseContentType: safeMime,
      responseContentDisposition: `attachment; filename="${sanitizeFileName(fileName)}"`,
      expiresInSec: this.presignExpiresInSec,
    });
  }

  public async healthCheck(): Promise<boolean> {
    return this.adapter.healthCheck(this.bucket);
  }
}
