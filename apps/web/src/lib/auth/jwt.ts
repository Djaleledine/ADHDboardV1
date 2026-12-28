import crypto from "node:crypto";
import { importPKCS8, importSPKI, jwtVerify, SignJWT, type JWTPayload } from "jose";
import { isBoardRole, type BoardRole } from "@velocanvas/sync";

export const DEFAULT_SESSION_TTL_SEC = 60 * 60 * 24 * 7; // 7 days
export const DEFAULT_SHARE_TTL_SEC = 60 * 60 * 24 * 7; // 7 days
export const MAX_SHARE_TTL_SEC = 60 * 60 * 24 * 365; // 365 days

export interface SessionTokenInput {
  sub: string;
  email: string;
  name?: string;
  orgId?: string | null;
  role?: BoardRole;
  jti?: string;
}

export interface SessionTokenClaims {
  typ: "session";
  jti: string;
  sub: string;
  email: string;
  name: string;
  orgId: string | null;
  role?: BoardRole;
  iat: number;
  exp: number;
}

export interface ShareTokenInput {
  shareId: string;
  boardId: string;
  exp?: number;
}

export interface ShareTokenClaims {
  typ: "share";
  shareId: string;
  boardId: string;
  role: "viewer";
  iat: number;
  exp: number;
}

export interface JwtSignOptions {
  privateKeyPem?: string;
  ttlSec?: number;
  nowSec?: number;
}

export interface JwtVerifyOptions {
  publicKeyPem?: string;
  nowSec?: number;
}

function normalizePem(raw: string): string {
  return raw.replace(/\\n/g, "\n").trim();
}

function resolvePrivateKeyPem(override?: string): string {
  const raw = override ?? process.env.JWT_PRIVATE_KEY ?? "";
  const pem = normalizePem(raw);
  if (!pem) {
    throw new Error("JWT_PRIVATE_KEY (Ed25519 PKCS#8 PEM) must be configured");
  }
  return pem;
}

function resolvePublicKeyPem(override?: string): string {
  const raw = override ?? process.env.JWT_PUBLIC_KEY ?? "";
  const pem = normalizePem(raw);
  if (!pem) {
    throw new Error("JWT_PUBLIC_KEY (Ed25519 SPKI PEM) must be configured");
  }
  return pem;
}

/**
 * Signs an Ed25519 (`EdDSA`) session JWT via `jose`.
 */
export async function signSessionToken(
  input: SessionTokenInput,
  options: JwtSignOptions = {}
): Promise<string> {
  if (!input.sub || !input.email) {
    throw new Error("Session token requires non-empty sub and email");
  }
  const privateKey = await importPKCS8(resolvePrivateKeyPem(options.privateKeyPem), "EdDSA");
  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  const ttlSec = Math.max(60, Math.floor(options.ttlSec ?? DEFAULT_SESSION_TTL_SEC));
  const jti = input.jti || crypto.randomUUID();

  const payload: JWTPayload = {
    typ: "session",
    email: input.email.toLowerCase().trim(),
    name: (input.name ?? input.email.split("@")[0] ?? "User").trim(),
    orgId: input.orgId ?? null,
  };
  if (input.role && isBoardRole(input.role)) {
    payload.role = input.role;
  }

  return new SignJWT(payload)
    .setProtectedHeader({ alg: "EdDSA", typ: "JWT" })
    .setSubject(input.sub)
    .setJti(jti)
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + ttlSec)
    .sign(privateKey);
}

/**
 * Verifies an Ed25519 (`EdDSA`) session JWT via `jose`.
 * Rejects algorithm confusion (`none`, `HS256`, `RS256`, etc.), share tokens,
 * and expired or malformed payloads.
 */
export async function verifySessionToken(
  token: string,
  options: JwtVerifyOptions = {}
): Promise<SessionTokenClaims> {
  if (!token || typeof token !== "string") {
    throw new Error("Session token is missing");
  }
  const publicKey = await importSPKI(resolvePublicKeyPem(options.publicKeyPem), "EdDSA");
  const currentDate =
    options.nowSec !== undefined ? new Date(options.nowSec * 1000) : new Date();

  const { payload, protectedHeader } = await jwtVerify(token, publicKey, {
    algorithms: ["EdDSA"],
    currentDate,
    clockTolerance: 30,
  });

  if (protectedHeader.alg !== "EdDSA") {
    throw new Error("Unsupported JWT algorithm");
  }
  if (payload.typ !== "session") {
    throw new Error("Invalid token type");
  }
  if (
    typeof payload.sub !== "string" ||
    !payload.sub ||
    typeof payload.jti !== "string" ||
    !payload.jti ||
    typeof payload.email !== "string" ||
    !payload.email ||
    typeof payload.iat !== "number" ||
    typeof payload.exp !== "number"
  ) {
    throw new Error("Session token missing required claims");
  }

  const orgId =
    typeof payload.orgId === "string" && payload.orgId.length > 0 ? payload.orgId : null;
  const role =
    typeof payload.role === "string" && isBoardRole(payload.role) ? payload.role : undefined;

  return {
    typ: "session",
    jti: payload.jti,
    sub: payload.sub,
    email: payload.email,
    name: typeof payload.name === "string" && payload.name ? payload.name : payload.email,
    orgId,
    role,
    iat: payload.iat,
    exp: payload.exp,
  };
}

/**
 * Signs an Ed25519 (`EdDSA`) share-link JWT strictly scoped to `role: "viewer"`.
 * Claim layout matches `apps/sync-server/src/auth.ts`'s `verifyShareJwt`.
 */
export async function signShareToken(
  input: ShareTokenInput,
  options: JwtSignOptions = {}
): Promise<string> {
  if (!input.shareId || !input.boardId) {
    throw new Error("Share token requires non-empty shareId and boardId");
  }
  const privateKey = await importPKCS8(resolvePrivateKeyPem(options.privateKeyPem), "EdDSA");
  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  const requestedExp =
    input.exp ?? nowSec + Math.floor(options.ttlSec ?? DEFAULT_SHARE_TTL_SEC);
  const maxExp = nowSec + MAX_SHARE_TTL_SEC;
  const exp = Math.min(Math.max(nowSec + 60, Math.floor(requestedExp)), maxExp);

  return new SignJWT({
    typ: "share",
    shareId: input.shareId,
    boardId: input.boardId,
    role: "viewer",
  })
    .setProtectedHeader({ alg: "EdDSA", typ: "JWT" })
    .setIssuedAt(nowSec)
    .setExpirationTime(exp)
    .sign(privateKey);
}

/**
 * Verifies an Ed25519 (`EdDSA`) share-link JWT and enforces `role === "viewer"`.
 */
export async function verifyShareToken(
  token: string,
  options: JwtVerifyOptions = {}
): Promise<ShareTokenClaims> {
  if (!token || typeof token !== "string") {
    throw new Error("Share token is missing");
  }
  const publicKey = await importSPKI(resolvePublicKeyPem(options.publicKeyPem), "EdDSA");
  const currentDate =
    options.nowSec !== undefined ? new Date(options.nowSec * 1000) : new Date();

  const { payload, protectedHeader } = await jwtVerify(token, publicKey, {
    algorithms: ["EdDSA"],
    currentDate,
    clockTolerance: 30,
  });

  if (protectedHeader.alg !== "EdDSA") {
    throw new Error("Unsupported JWT algorithm");
  }
  if (
    typeof payload.shareId !== "string" ||
    !payload.shareId ||
    typeof payload.boardId !== "string" ||
    !payload.boardId ||
    payload.role !== "viewer" ||
    typeof payload.iat !== "number" ||
    typeof payload.exp !== "number"
  ) {
    throw new Error("Share token missing required viewer claims");
  }

  return {
    typ: "share",
    shareId: payload.shareId,
    boardId: payload.boardId,
    role: "viewer",
    iat: payload.iat,
    exp: payload.exp,
  };
}
