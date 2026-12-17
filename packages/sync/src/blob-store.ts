import { openDB, type DBSchema, type IDBPDatabase } from "idb";

export interface StoredBlob {
  hash: string;
  mimeType: string;
  fileName: string;
  size: number;
  data: ArrayBuffer;
  createdAt: number;
}

interface BlobDBSchema extends DBSchema {
  blobs: {
    key: string;
    value: StoredBlob;
  };
}

const BLOB_DB_NAME = "velocanvas-blob-store";
const BLOB_DB_VERSION = 1;

export async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
  const bytes = new Uint8Array(hashBuffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Content-addressed local binary blob store (PDFs, Videos, Images).
 * Keeps large binary media completely out of the CRDT document; the CRDT
 * only stores lightweight SHA-256 hashes, while media syncs via HTTP/WS chunks.
 */
export class ContentAddressedBlobStore {
  private dbPromise: Promise<IDBPDatabase<BlobDBSchema> | null>;
  private syncServerHttpUrl?: string;

  constructor(syncServerHttpUrl?: string) {
    this.syncServerHttpUrl = syncServerHttpUrl;
    if (typeof indexedDB === "undefined") {
      this.dbPromise = Promise.resolve(null);
    } else {
      this.dbPromise = openDB<BlobDBSchema>(BLOB_DB_NAME, BLOB_DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains("blobs")) {
            db.createObjectStore("blobs", { keyPath: "hash" });
          }
        },
      });
    }
  }

  public async putFile(file: File): Promise<StoredBlob> {
    const data = await file.arrayBuffer();
    const hash = await sha256Hex(data);
    const record: StoredBlob = {
      hash,
      mimeType: file.type || "application/octet-stream",
      fileName: file.name,
      size: data.byteLength,
      data,
      createdAt: Date.now(),
    };

    const db = await this.dbPromise;
    if (db) await db.put("blobs", record);

    // Best-effort background upload to self-hosted sync server when online
    if (this.syncServerHttpUrl) {
      void this.uploadToServer(record).catch(() => {
        // Offline-first: remains safely cached in IndexedDB
      });
    }

    return record;
  }

  public async putBytes(
    hash: string,
    data: ArrayBuffer,
    mimeType: string,
    fileName = hash
  ): Promise<StoredBlob> {
    const record: StoredBlob = {
      hash,
      mimeType,
      fileName,
      size: data.byteLength,
      data,
      createdAt: Date.now(),
    };
    const db = await this.dbPromise;
    if (db) await db.put("blobs", record);
    return record;
  }

  public async get(hash: string): Promise<StoredBlob | undefined> {
    const db = await this.dbPromise;
    const local = db ? await db.get("blobs", hash) : undefined;
    if (local) return local;

    if (this.syncServerHttpUrl) {
      const remote = await this.downloadFromServer(hash);
      if (remote) {
        if (db) await db.put("blobs", remote);
        return remote;
      }
    }
    return undefined;
  }

  public async getObjectUrl(hash: string): Promise<string | null> {
    const record = await this.get(hash);
    if (!record) return null;
    const blob = new Blob([record.data], { type: record.mimeType });
    return URL.createObjectURL(blob);
  }

  private async uploadToServer(record: StoredBlob): Promise<void> {
    if (!this.syncServerHttpUrl) return;
    await fetch(`${this.syncServerHttpUrl.replace(/\/$/, "")}/blobs/${record.hash}`, {
      method: "PUT",
      headers: {
        "Content-Type": record.mimeType,
        "X-VeloCanvas-Filename": encodeURIComponent(record.fileName),
      },
      body: record.data,
    });
  }

  private async downloadFromServer(hash: string): Promise<StoredBlob | undefined> {
    if (!this.syncServerHttpUrl) return undefined;
    try {
      const res = await fetch(`${this.syncServerHttpUrl.replace(/\/$/, "")}/blobs/${hash}`);
      if (!res.ok) return undefined;
      const data = await res.arrayBuffer();
      const mimeType = res.headers.get("Content-Type") ?? "application/octet-stream";
      const fileName = decodeURIComponent(res.headers.get("X-VeloCanvas-Filename") ?? hash);
      return {
        hash,
        mimeType,
        fileName,
        size: data.byteLength,
        data,
        createdAt: Date.now(),
      };
    } catch {
      return undefined;
    }
  }
}
