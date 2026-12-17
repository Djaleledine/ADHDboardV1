import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export interface DiskBlobMeta {
  hash: string;
  mimeType: string;
  fileName: string;
  size: number;
}

/**
 * Content-addressed binary blob store on disk.
 * Validates SHA-256 digests on PUT so clients cannot poison hashes.
 */
export class DiskBlobStore {
  private readonly blobsDir: string;

  constructor(dataDir: string) {
    this.blobsDir = path.join(dataDir, "blobs");
  }

  public async init(): Promise<void> {
    await fs.mkdir(this.blobsDir, { recursive: true });
  }

  private isValidHash(hash: string): boolean {
    return /^[a-f0-9]{64}$/i.test(hash);
  }

  public async put(hash: string, data: Buffer, mimeType: string, fileName: string): Promise<DiskBlobMeta> {
    if (!this.isValidHash(hash)) {
      throw new Error("Invalid SHA-256 blob hash");
    }
    const actualHash = crypto.createHash("sha256").update(data).digest("hex");
    if (actualHash.toLowerCase() !== hash.toLowerCase()) {
      throw new Error(`SHA-256 mismatch: expected ${hash}, got ${actualHash}`);
    }

    const binPath = path.join(this.blobsDir, `${actualHash}.bin`);
    const metaPath = path.join(this.blobsDir, `${actualHash}.json`);
    const meta: DiskBlobMeta = {
      hash: actualHash,
      mimeType,
      fileName,
      size: data.byteLength,
    };

    await fs.writeFile(binPath, data);
    await fs.writeFile(metaPath, JSON.stringify(meta), "utf8");
    return meta;
  }

  public async get(hash: string): Promise<{ meta: DiskBlobMeta; data: Buffer } | null> {
    if (!this.isValidHash(hash)) return null;
    const lower = hash.toLowerCase();
    try {
      const [metaRaw, data] = await Promise.all([
        fs.readFile(path.join(this.blobsDir, `${lower}.json`), "utf8"),
        fs.readFile(path.join(this.blobsDir, `${lower}.bin`)),
      ]);
      return { meta: JSON.parse(metaRaw) as DiskBlobMeta, data };
    } catch {
      return null;
    }
  }
}
