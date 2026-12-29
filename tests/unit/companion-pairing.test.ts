import crypto from "node:crypto";
import { describe, expect, it } from "vitest";

interface PairingRow {
  id: string;
  board_id: string;
  room_id: string;
  user_id: string;
  token_hash: string;
  device_label: string | null;
  expires_at: number;
  consumed_at: number | null;
  revoked_at: number | null;
}

const PAIRING_TTL_MS = 120_000;

function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex");
}

function createMockStore() {
  const pairings = new Map<string, PairingRow>();
  const members = new Map<string, Set<string>>();
  const wsTickets: Array<{ jti: string; userId: string; boardId: string; roomId: string }> = [];

  return {
    pairings,
    members,
    wsTickets,
    grantBoardAccess(boardId: string, userId: string) {
      const set = members.get(boardId) ?? new Set<string>();
      set.add(userId);
      members.set(boardId, set);
    },
    issue(boardId: string, roomId: string, userId: string, nowMs = Date.now(), deviceLabel = "pc-1") {
      const pairingCode = crypto.randomBytes(32).toString("base64url");
      const tokenHash = hashToken(pairingCode);
      pairings.set(tokenHash, {
        id: crypto.randomUUID(),
        board_id: boardId,
        room_id: roomId,
        user_id: userId,
        token_hash: tokenHash,
        device_label: deviceLabel,
        expires_at: nowMs + PAIRING_TTL_MS,
        consumed_at: null,
        revoked_at: null,
      });
      return { pairingCode, tokenHash, expiresAt: nowMs + PAIRING_TTL_MS };
    },
    claim(pairingCode: string, userId: string, nowMs = Date.now(), secret = "test-ticket-secret") {
      const tokenHash = hashToken(pairingCode);
      const row = pairings.get(tokenHash);
      if (!row || row.consumed_at !== null || row.revoked_at !== null || row.expires_at <= nowMs) {
        return { status: 403 as const, error: "invalid_or_expired_pairing" };
      }
      const allowed = members.get(row.board_id)?.has(userId) ?? false;
      if (!allowed) {
        return { status: 403 as const, error: "forbidden" };
      }
      row.consumed_at = nowMs;
      const nowSec = Math.floor(nowMs / 1000);
      const jti = crypto.randomUUID();
      wsTickets.push({ jti, userId, boardId: row.board_id, roomId: row.room_id });
      const payloadB64 = Buffer.from(
        JSON.stringify({
          jti,
          sub: userId,
          roomId: row.board_id,
          role: "editor",
          iat: nowSec,
          exp: nowSec + 60,
        }),
        "utf8",
      ).toString("base64url");
      const signingInput = `v1.${payloadB64}`;
      const sigB64 = crypto
        .createHmac("sha256", secret)
        .update(signingInput, "utf8")
        .digest("base64url");
      return {
        status: 200 as const,
        boardId: row.board_id,
        roomId: row.room_id,
        pcClientId: row.device_label ?? row.user_id,
        wsTicket: `${signingInput}.${sigB64}`,
      };
    },
  };
}

describe("companion pairing security model", () => {
  it("rejects pairing tokens older than 120 seconds with 403", () => {
    const store = createMockStore();
    store.grantBoardAccess("board-1", "user-1");
    const t0 = 1_700_000_000_000;
    const issued = store.issue("board-1", "room-1", "user-1", t0);

    const expired = store.claim(issued.pairingCode, "user-1", t0 + 120_001);
    expect(expired.status).toBe(403);
    expect(store.wsTickets).toHaveLength(0);
  });

  it("enforces single-use replay rejection (403 on second claim)", () => {
    const store = createMockStore();
    store.grantBoardAccess("board-1", "user-1");
    const t0 = 1_700_000_000_000;
    const issued = store.issue("board-1", "room-1", "user-1", t0);

    const first = store.claim(issued.pairingCode, "user-1", t0 + 15_000);
    expect(first.status).toBe(200);
    if (first.status === 200) {
      expect(first.wsTicket.startsWith("v1.")).toBe(true);
    }

    const replay = store.claim(issued.pairingCode, "user-1", t0 + 16_000);
    expect(replay.status).toBe(403);
    expect(store.wsTickets).toHaveLength(1);
  });

  it("rejects unauthorized users with 403 without burning the victim's pairing code", () => {
    const store = createMockStore();
    store.grantBoardAccess("board-1", "owner-1");
    const t0 = 1_700_000_000_000;
    const issued = store.issue("board-1", "room-1", "owner-1", t0);

    const intruder = store.claim(issued.pairingCode, "intruder-2", t0 + 5_000);
    expect(intruder.status).toBe(403);
    expect(intruder.error).toBe("forbidden");

    // Victim's pairing link must still succeed cleanly (not burned by intruder)
    const owner = store.claim(issued.pairingCode, "owner-1", t0 + 6_000);
    expect(owner.status).toBe(200);
  });

  it("encodes 107+ byte and 260+ byte pairing URLs into valid square QR matrices (V1..V10)", async () => {
    const { encodeQrMatrix } = await import(
      "../../apps/web/src/components/companion/PairMobileModal"
    );

    const urls = [
      "https://v.eu/m",
      `https://adhdboardv1.vercel.app/m/pair?code=${"A".repeat(65)}`,
      `https://adhdboardv1.vercel.app/m/pair?code=${"B".repeat(120)}`,
      `https://adhdboardv1.vercel.app/m/pair?code=${"C".repeat(220)}`,
    ];

    for (const url of urls) {
      const matrix = encodeQrMatrix(url);
      expect(matrix).not.toBeNull();
      const size = matrix!.length;
      expect(size).toBeGreaterThanOrEqual(21);
      expect(matrix![0]?.length).toBe(size);
      // Verify 7x7 top-left finder outer border
      for (let i = 0; i < 7; i++) {
        expect(matrix![0]?.[i]).toBe(true);
        expect(matrix![6]?.[i]).toBe(true);
        expect(matrix![i]?.[0]).toBe(true);
        expect(matrix![i]?.[6]).toBe(true);
      }
    }

    expect(encodeQrMatrix("X".repeat(280))).toBeNull();
  });
});
