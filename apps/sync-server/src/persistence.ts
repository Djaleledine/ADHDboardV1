import fs from "node:fs/promises";
import path from "node:path";

/**
 * File-backed room snapshot persistence for the self-hosted sync server.
 * Writes atomic binary Yjs state snapshots to disk so rooms survive restarts.
 */
export class RoomPersistence {
  private readonly roomsDir: string;
  private readonly checkpointsDir: string;

  constructor(dataDir: string) {
    this.roomsDir = path.join(dataDir, "rooms");
    this.checkpointsDir = path.join(dataDir, "checkpoints");
  }

  public async init(): Promise<void> {
    await fs.mkdir(this.roomsDir, { recursive: true });
    await fs.mkdir(this.checkpointsDir, { recursive: true });
  }

  private roomFile(roomId: string): string {
    const safe = roomId.replace(/[^a-zA-Z0-9_-]/g, "_");
    return path.join(this.roomsDir, `${safe}.yjs`);
  }

  public async loadRoom(roomId: string): Promise<Uint8Array | null> {
    try {
      const buf = await fs.readFile(this.roomFile(roomId));
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    } catch {
      return null;
    }
  }

  public async saveRoom(roomId: string, state: Uint8Array): Promise<void> {
    const target = this.roomFile(roomId);
    const tmp = `${target}.tmp`;
    await fs.writeFile(tmp, state);
    await fs.rename(tmp, target);
  }

  public async saveCheckpoint(roomId: string, state: Uint8Array): Promise<void> {
    const safe = roomId.replace(/[^a-zA-Z0-9_-]/g, "_");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const target = path.join(this.checkpointsDir, `${safe}_${stamp}.yjs`);
    await fs.writeFile(target, state);
  }
}
