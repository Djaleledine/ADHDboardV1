import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import {
  isOriginAllowed,
  issueWsTicket,
  parseAllowedOrigins,
  signWsTicket,
  TicketReplayCache,
  timingSafeEqualStr,
  verifyShareJwt,
  verifyWsTicket,
} from "../../apps/sync-server/src/auth";
import {
  ALLOWED_BLOB_MIME_TYPES,
  detectMimeFromMagicBytes,
  DiskBlobStore,
  sanitizeFileName,
} from "../../apps/sync-server/src/blob-store";
import { createSyncServer, type SyncServerInstance } from "../../apps/sync-server/src/index";
import {
  ALL_ROLES,
  effectiveBoardRole,
  getPermissionsForRole,
  hasPermission,
  isRoleAtLeast,
  isValidRole,
  type OrgRole,
  type PermissionAction,
} from "@velocanvas/db";
import { WebSocket } from "ws";

function base64Url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function signEd25519Jwt(
  payload: Record<string, unknown>,
  privateKeyPem: string,
  algHeader: string = "EdDSA"
): string {
  const headerB64 = base64Url(JSON.stringify({ alg: algHeader, typ: "JWT" }));
  const payloadB64 = base64Url(JSON.stringify(payload));
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "utf8");
  const sig = crypto.sign(null, signingInput, privateKeyPem);
  return `${headerB64}.${payloadB64}.${sig.toString("base64url")}`;
}

async function rawUpgradeStatus(url: string, headers: Record<string, string> = {}): Promise<number> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    let settled = false;
    ws.once("unexpected-response", (_req, res) => {
      if (settled) return;
      settled = true;
      res.resume();
      ws.terminate();
      resolve(res.statusCode ?? 0);
    });
    ws.once("open", () => {
      if (settled) return;
      settled = true;
      ws.close();
      resolve(101);
    });
    ws.once("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

describe("Sync Server Auth (HMAC tickets, Replay Cache, Ed25519 Share JWT, Origins)", () => {
  const secret = "test-ticket-secret-must-be-long-and-random";

  it("performs constant-time equality even across mismatched lengths", () => {
    expect(timingSafeEqualStr("s3cr3t-pass", "s3cr3t-pass")).toBe(true);
    expect(timingSafeEqualStr("s3cr3t-pass", "s3cr3t-pas")).toBe(false);
    expect(timingSafeEqualStr("short", "a-much-longer-secret-string")).toBe(false);
    expect(timingSafeEqualStr("", "")).toBe(true);
  });

  it("issues and verifies HMAC-SHA256 WS tickets with room binding and expiry", () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const issued = issueWsTicket(
      { sub: "user-1", roomId: "room-alpha", role: "editor" },
      secret,
      120,
      nowSec
    );

    expect(issued.ticket.startsWith("v1.")).toBe(true);
    const verified = verifyWsTicket(issued.ticket, secret, {
      expectedRoomId: "room-alpha",
      nowSec,
    });
    expect(verified).not.toBeNull();
    expect(verified?.sub).toBe("user-1");
    expect(verified?.role).toBe("editor");

    // Wrong room rejected
    expect(
      verifyWsTicket(issued.ticket, secret, { expectedRoomId: "room-beta", nowSec })
    ).toBeNull();

    // Tampered signature rejected
    expect(verifyWsTicket(`${issued.ticket}x`, secret, { nowSec })).toBeNull();

    // Wrong secret rejected
    expect(verifyWsTicket(issued.ticket, "wrong-secret", { nowSec })).toBeNull();

    // Expired ticket rejected
    expect(verifyWsTicket(issued.ticket, secret, { nowSec: nowSec + 121 })).toBeNull();

    // Convenience helper works identically
    const quick = signWsTicket({ sub: "u2", roomId: "r2", role: "viewer" }, secret, 60);
    expect(verifyWsTicket(quick, secret, { expectedRoomId: "r2" })?.role).toBe("viewer");
  });

  it("enforces single-use JTI replay protection and lazy pruning", () => {
    const cache = new TicketReplayCache(100);
    const nowSec = 1_700_000_000;
    const expSec = nowSec + 60;

    expect(cache.consume("jti-1", expSec, nowSec)).toBe(true);
    expect(cache.has("jti-1", nowSec)).toBe(true);
    // Replay rejected
    expect(cache.consume("jti-1", expSec, nowSec + 10)).toBe(false);
    // Already-expired JTI rejected
    expect(cache.consume("jti-expired", nowSec - 1, nowSec)).toBe(false);
    // Prune clears expired entry
    expect(cache.prune(expSec + 1)).toBe(1);
    expect(cache.has("jti-1", expSec + 1)).toBe(false);
  });

  it("verifies Ed25519 share JWT strictly scoped to role=viewer and rejects alg confusion", () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
    const pubPem = publicKey.export({ type: "spki", format: "pem" }).toString();
    const privPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const nowSec = Math.floor(Date.now() / 1000);

    const validJwt = signEd25519Jwt(
      { shareId: "shr-1", boardId: "board-42", role: "viewer", iat: nowSec, exp: nowSec + 3600 },
      privPem
    );
    const claims = verifyShareJwt(validJwt, pubPem, nowSec);
    expect(claims).toEqual({
      shareId: "shr-1",
      boardId: "board-42",
      role: "viewer",
      iat: nowSec,
      exp: nowSec + 3600,
    });

    // Reject elevated role in share token
    const elevatedJwt = signEd25519Jwt(
      { shareId: "shr-2", boardId: "board-42", role: "editor", iat: nowSec, exp: nowSec + 3600 },
      privPem
    );
    expect(verifyShareJwt(elevatedJwt, pubPem, nowSec)).toBeNull();

    // Reject algorithm confusion (none / HS256)
    const hs256Jwt = signEd25519Jwt(
      { shareId: "shr-3", boardId: "board-42", role: "viewer", iat: nowSec, exp: nowSec + 3600 },
      privPem,
      "HS256"
    );
    expect(verifyShareJwt(hs256Jwt, pubPem, nowSec)).toBeNull();

    const noneJwt = `${base64Url(JSON.stringify({ alg: "none", typ: "JWT" }))}.${base64Url(
      JSON.stringify({ shareId: "shr-4", boardId: "board-42", role: "viewer", exp: nowSec + 3600 })
    )}.`;
    expect(verifyShareJwt(noneJwt, pubPem, nowSec)).toBeNull();

    // Reject expired share token
    const expiredJwt = signEd25519Jwt(
      { shareId: "shr-5", boardId: "board-42", role: "viewer", iat: nowSec - 100, exp: nowSec - 1 },
      privPem
    );
    expect(verifyShareJwt(expiredJwt, pubPem, nowSec)).toBeNull();
  });

  it("strips wildcard '*' from ALLOWED_ORIGINS and rejects disallowed origins", () => {
    const parsed = parseAllowedOrigins("*, https://app.velocanvas.io/, http://localhost:3000, ftp://bad.example");
    expect(parsed).toEqual(["https://app.velocanvas.io", "http://localhost:3000"]);

    expect(isOriginAllowed("https://app.velocanvas.io", parsed, false)).toBe(true);
    expect(isOriginAllowed("https://evil.example", parsed, false)).toBe(false);
    expect(isOriginAllowed("null", parsed, false)).toBe(false);
    expect(isOriginAllowed("https://anything.example", ["*"], false)).toBe(false);
    expect(isOriginAllowed(undefined, parsed, false)).toBe(false);
    expect(isOriginAllowed(undefined, parsed, true)).toBe(true);
  });

  describe("Ephemeral HTTP/WS integration hardening", () => {
    let instance: SyncServerInstance | null = null;
    let tmpDir = "";

    afterEach(async () => {
      await instance?.close();
      instance = null;
      if (tmpDir) {
        await fs.rm(tmpDir, { recursive: true, force: true });
        tmpDir = "";
      }
    });

    it("rejects ?mode=view bypass, ?pass= query param, disallowed origin, and ticket replay", async () => {
      tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "vc-sync-auth-"));
      instance = await createSyncServer({
        port: 0,
        host: "127.0.0.1",
        dataDir: tmpDir,
        roomPasscode: "s3cr3t-pass",
        ticketSecret: secret,
        allowedOrigins: ["https://app.velocanvas.io"],
        allowEmptyOrigin: false,
        allowAnonymousRooms: false,
      });
      const { port } = await instance.start();

      // ?mode=view without ticket must be rejected with 403
      const modeViewStatus = await rawUpgradeStatus(
        `ws://127.0.0.1:${port}/rooms/secure-room?mode=view`,
        { Origin: "https://app.velocanvas.io" }
      );
      expect(modeViewStatus).toBe(403);

      // ?pass= query param without ticket must be rejected with 403
      const queryPassStatus = await rawUpgradeStatus(
        `ws://127.0.0.1:${port}/rooms/secure-room?pass=s3cr3t-pass`,
        { Origin: "https://app.velocanvas.io" }
      );
      expect(queryPassStatus).toBe(403);

      // Mint valid ticket via POST /tickets
      const ticketRes = await fetch(`http://127.0.0.1:${port}/tickets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer s3cr3t-pass",
          Origin: "https://app.velocanvas.io",
        },
        body: JSON.stringify({ roomId: "secure-room", role: "editor" }),
      });
      expect(ticketRes.status).toBe(200);
      const { ticket } = (await ticketRes.json()) as { ticket: string };
      expect(ticket).toBeTruthy();

      // Disallowed Origin with valid ticket rejected with 403
      const badOriginStatus = await rawUpgradeStatus(
        `ws://127.0.0.1:${port}/rooms/secure-room?ticket=${encodeURIComponent(ticket)}`,
        { Origin: "https://evil.example" }
      );
      expect(badOriginStatus).toBe(403);

      // First use succeeds (101 Switching Protocols)
      const firstUse = await rawUpgradeStatus(
        `ws://127.0.0.1:${port}/rooms/secure-room?ticket=${encodeURIComponent(ticket)}`,
        { Origin: "https://app.velocanvas.io" }
      );
      expect(firstUse).toBe(101);

      // Second use (replay) rejected with 403
      const replayStatus = await rawUpgradeStatus(
        `ws://127.0.0.1:${port}/rooms/secure-room?ticket=${encodeURIComponent(ticket)}`,
        { Origin: "https://app.velocanvas.io" }
      );
      expect(replayStatus).toBe(403);
    });
  });
});

describe("DiskBlobStore security (magic bytes, streaming SHA-256, .tmp cleanup)", () => {
  let tmpDir = "";
  let store: DiskBlobStore;

  afterEach(async () => {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
      tmpDir = "";
    }
  });

  async function initStore(maxBlobBytes = 1024 * 1024) {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "vc-blob-sec-"));
    store = new DiskBlobStore(tmpDir, { maxBlobBytes });
    await store.init();
  }

  function sha256(buf: Buffer): string {
    return crypto.createHash("sha256").update(buf).digest("hex");
  }

  it("sniffs only allowlisted binary magic bytes and rejects HTML/SVG/scripts", () => {
    expect(ALLOWED_BLOB_MIME_TYPES.has("text/html")).toBe(false);
    expect(ALLOWED_BLOB_MIME_TYPES.has("image/svg+xml")).toBe(false);

    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(detectMimeFromMagicBytes(pngHeader, "image/png")).toBe("image/png");
    expect(detectMimeFromMagicBytes(Buffer.from("%PDF-1.7\n1 0 obj"), "application/pdf")).toBe(
      "application/pdf"
    );
    expect(detectMimeFromMagicBytes(Buffer.from("<script>alert(1)</script>"), "image/png")).toBeNull();
    expect(detectMimeFromMagicBytes(Buffer.from('<svg onload="alert(1)">'), "image/png")).toBeNull();
    expect(detectMimeFromMagicBytes(Buffer.from("<html><body>x</body></html>"), "image/png")).toBeNull();
  });

  it("rejects spoofed HTML/SVG uploads with 415 and leaves zero .tmp or .bin files", async () => {
    await initStore();
    const evilHtml = Buffer.from("<script>alert('xss')</script>".repeat(2));
    const hash = sha256(evilHtml);

    await expect(
      store.putStream(hash, Readable.from([evilHtml]), "image/png", "fake.png")
    ).rejects.toMatchObject({ name: "BlobValidationError", status: 415 });

    const evilSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');
    await expect(
      store.putStream(sha256(evilSvg), Readable.from([evilSvg]), "image/webp", "fake.svg")
    ).rejects.toMatchObject({ name: "BlobValidationError", status: 415 });

    const entries = await fs.readdir(path.join(tmpDir, "blobs"));
    expect(entries).toEqual([]);
  });

  it("rejects streaming SHA-256 mismatch with 400 and cleans up .tmp files", async () => {
    await initStore();
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    const wrongHash = "0".repeat(64);

    await expect(
      store.putStream(wrongHash, Readable.from([validPng]), "image/png", "img.png")
    ).rejects.toMatchObject({ name: "BlobValidationError", status: 400 });

    const entries = await fs.readdir(path.join(tmpDir, "blobs"));
    expect(entries).toEqual([]);
  });

  it("rejects oversize streams with 413 and cleans up .tmp files", async () => {
    await initStore(64);
    const oversizedPdf = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(128, 0x41)]);
    await expect(
      store.putStream(sha256(oversizedPdf), Readable.from([oversizedPdf]), "application/pdf", "big.pdf")
    ).rejects.toMatchObject({ name: "BlobValidationError", status: 413 });

    const entries = await fs.readdir(path.join(tmpDir, "blobs"));
    expect(entries).toEqual([]);
  });

  it("stores valid PDF, sanitizes filename, and scopes downloads by boardId", async () => {
    await initStore();
    const pdfBytes = Buffer.from("%PDF-1.7\n%VeloCanvas test document\n%%EOF");
    const hash = sha256(pdfBytes);

    const meta = await store.putStream(
      hash,
      Readable.from([pdfBytes]),
      "application/pdf",
      '../../evil"name\r\n.pdf',
      1024 * 1024,
      "board-a"
    );

    expect(meta.mimeType).toBe("application/pdf");
    expect(meta.fileName).not.toMatch(/["\r\n/\\]/);
    expect(sanitizeFileName('a"b\r\n;c.pdf')).toBe("a_b_c.pdf");

    const allowed = await store.get(hash, "board-a");
    expect(allowed?.data.equals(pdfBytes)).toBe(true);

    const crossBoard = await store.get(hash, "board-b");
    expect(crossBoard).toBeNull();
  });
});

describe("RBAC 5-role permission matrix (@velocanvas/db)", () => {
  const matrix: Record<OrgRole, PermissionAction[]> = {
    owner: [
      "board:read",
      "board:write",
      "board:comment",
      "board:share",
      "board:delete",
      "workspace:manage",
      "org:manage_members",
      "org:manage_sso",
      "org:manage_billing",
    ],
    admin: [
      "board:read",
      "board:write",
      "board:comment",
      "board:share",
      "board:delete",
      "workspace:manage",
      "org:manage_members",
      "org:manage_sso",
    ],
    editor: ["board:read", "board:write", "board:comment", "board:share"],
    commenter: ["board:read", "board:comment"],
    viewer: ["board:read"],
  };

  const allActions: PermissionAction[] = matrix.owner;

  it("matches exact permission sets for all 5 roles", () => {
    expect([...ALL_ROLES]).toEqual(["viewer", "commenter", "editor", "admin", "owner"]);
    for (const role of ALL_ROLES) {
      expect(isValidRole(role)).toBe(true);
      const expected = new Set(matrix[role]);
      for (const action of allActions) {
        expect(hasPermission(role, action)).toBe(expected.has(action));
      }
      expect(new Set(getPermissionsForRole(role))).toEqual(expected);
    }
    expect(isValidRole("superadmin")).toBe(false);
  });

  it("evaluates role precedence and effectiveBoardRole correctly", () => {
    expect(effectiveBoardRole("viewer", "editor")).toBe("editor");
    expect(effectiveBoardRole("admin", "viewer")).toBe("admin");
    expect(effectiveBoardRole(null, "commenter")).toBe("commenter");
    expect(effectiveBoardRole("owner", null)).toBe("owner");
    expect(effectiveBoardRole(null, null)).toBeNull();
    expect(isRoleAtLeast("editor", "commenter")).toBe(true);
    expect(isRoleAtLeast("viewer", "commenter")).toBe(false);
  });
});
