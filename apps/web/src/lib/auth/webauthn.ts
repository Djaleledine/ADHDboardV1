import crypto from "node:crypto";
import { isRequestSecure, parseCookieHeader } from "./session.js";

export const PASSKEY_CHALLENGE_COOKIE_NAME = "vc_webauthn_tx";
export const PASSKEY_CHALLENGE_TTL_SEC = 300; // 5 minutes
export const PASSKEY_RP_NAME = "VeloCanvas";

export type PasskeyPurpose = "register" | "login";

export interface PasskeyChallengePayload {
  challenge: string;
  purpose: PasskeyPurpose;
  userId?: string;
  email?: string;
  rpId: string;
  origin: string;
  exp: number;
}

export interface RpConfig {
  rpId: string;
  rpName: string;
  origin: string;
}

export interface StoredWebAuthnCredentialDescriptor {
  id: string; // base64url credential id
  transports?: string[];
}

export interface PublicKeyCredentialCreationOptionsLike {
  challenge: string;
  rp: { name: string; id: string };
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: Array<{ alg: number; type: "public-key" }>;
  timeout: number;
  attestation: "none";
  authenticatorSelection: {
    residentKey: "preferred";
    userVerification: "preferred";
  };
  excludeCredentials: Array<{ id: string; type: "public-key"; transports?: string[] }>;
}

export interface PublicKeyCredentialRequestOptionsLike {
  challenge: string;
  rpId: string;
  timeout: number;
  userVerification: "preferred";
  allowCredentials: Array<{ id: string; type: "public-key"; transports?: string[] }>;
}

export interface ParsedRegistrationResult {
  credentialId: string; // base64url
  publicKeySpkiBase64Url: string;
  signCount: number;
  rpIdHashValid: boolean;
  userPresent: boolean;
  userVerified: boolean;
}

export interface ParsedAssertionResult {
  verified: boolean;
  newSignCount: number;
  userPresent: boolean;
  userVerified: boolean;
  signCountAnomaly: boolean;
  error?: string;
}

function resolveChallengeSecret(override?: string): string {
  const secret = (
    override ??
    process.env.WEBAUTHN_CHALLENGE_SECRET ??
    process.env.INTEGRATION_ENCRYPTION_KEY ??
    process.env.TICKET_SECRET ??
    ""
  ).trim();
  if (!secret) {
    throw new Error(
      "WEBAUTHN_CHALLENGE_SECRET (or INTEGRATION_ENCRYPTION_KEY) must be configured for Passkey challenges"
    );
  }
  return secret;
}

/**
 * Derives Relying Party (RP) ID and expected origin from configuration or incoming request.
 */
export function resolveRpConfig(req: Request): RpConfig {
  const configuredOrigin = (process.env.NEXT_PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "");
  let origin = configuredOrigin;
  if (!origin) {
    try {
      const url = new URL(req.url);
      const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || url.protocol.replace(/:$/, "");
      const host = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || req.headers.get("host") || url.host;
      origin = `${proto}://${host}`;
    } catch {
      origin = "http://localhost:3000";
    }
  }

  let rpId = (process.env.WEBAUTHN_RP_ID ?? "").trim();
  if (!rpId) {
    try {
      rpId = new URL(origin).hostname;
    } catch {
      rpId = "localhost";
    }
  }

  return {
    rpId,
    rpName: process.env.WEBAUTHN_RP_NAME?.trim() || PASSKEY_RP_NAME,
    origin,
  };
}

function signChallengeBody(bodyBase64Url: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(bodyBase64Url, "utf8")
    .digest("base64url");
}

/**
 * Mints a random 32-byte WebAuthn challenge sealed inside an HMAC-SHA256 signed HttpOnly cookie.
 */
export function mintPasskeyChallengeCookie(params: {
  purpose: PasskeyPurpose;
  rpId: string;
  origin: string;
  userId?: string;
  email?: string;
  ttlSec?: number;
  secure?: boolean;
  secret?: string;
}): { challenge: string; cookieValue: string; setCookieHeader: string; payload: PasskeyChallengePayload } {
  const secret = resolveChallengeSecret(params.secret);
  const ttlSec = Math.max(60, Math.min(900, Math.floor(params.ttlSec ?? PASSKEY_CHALLENGE_TTL_SEC)));
  const challenge = crypto.randomBytes(32).toString("base64url");
  const payload: PasskeyChallengePayload = {
    challenge,
    purpose: params.purpose,
    rpId: params.rpId,
    origin: params.origin,
    exp: Math.floor(Date.now() / 1000) + ttlSec,
  };
  if (params.userId) payload.userId = params.userId;
  if (params.email) payload.email = params.email;

  const bodyB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sigB64 = signChallengeBody(bodyB64, secret);
  const cookieValue = `${bodyB64}.${sigB64}`;

  const parts = [
    `${PASSKEY_CHALLENGE_COOKIE_NAME}=${cookieValue}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${ttlSec}`,
  ];
  if (params.secure ?? process.env.NODE_ENV === "production") {
    parts.push("Secure");
  }

  return {
    challenge,
    cookieValue,
    setCookieHeader: parts.join("; "),
    payload,
  };
}

export function buildClearPasskeyChallengeCookie(req?: Request): string {
  const secure = req ? isRequestSecure(req) : process.env.NODE_ENV === "production";
  const parts = [
    `${PASSKEY_CHALLENGE_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

/**
 * Verifies the HMAC-signed WebAuthn challenge cookie using constant-time comparison.
 */
export function verifyPasskeyChallengeCookie(
  cookieHeader: string | null,
  expectedPurpose: PasskeyPurpose,
  secretOverride?: string
): PasskeyChallengePayload | null {
  if (!cookieHeader) return null;
  let secret: string;
  try {
    secret = resolveChallengeSecret(secretOverride);
  } catch {
    return null;
  }

  const cookies = parseCookieHeader(cookieHeader);
  const raw = cookies[PASSKEY_CHALLENGE_COOKIE_NAME];
  if (!raw) return null;

  const dotIdx = raw.indexOf(".");
  if (dotIdx <= 0 || dotIdx !== raw.lastIndexOf(".")) return null;

  const bodyB64 = raw.slice(0, dotIdx);
  const providedSigB64 = raw.slice(dotIdx + 1);
  if (!bodyB64 || !providedSigB64) return null;

  const expectedSigBuf = crypto.createHmac("sha256", secret).update(bodyB64, "utf8").digest();
  let providedSigBuf: Buffer;
  try {
    providedSigBuf = Buffer.from(providedSigB64, "base64url");
  } catch {
    return null;
  }
  if (expectedSigBuf.byteLength !== providedSigBuf.byteLength) return null;
  if (!crypto.timingSafeEqual(expectedSigBuf, providedSigBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(bodyB64, "base64url").toString("utf8")) as PasskeyChallengePayload;
    if (
      !parsed ||
      typeof parsed.challenge !== "string" ||
      parsed.purpose !== expectedPurpose ||
      typeof parsed.rpId !== "string" ||
      typeof parsed.origin !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function buildRegistrationOptions(params: {
  challenge: string;
  rp: RpConfig;
  userId: string;
  email: string;
  displayName: string;
  excludeCredentials?: StoredWebAuthnCredentialDescriptor[];
}): PublicKeyCredentialCreationOptionsLike {
  return {
    challenge: params.challenge,
    rp: {
      name: params.rp.rpName,
      id: params.rp.rpId,
    },
    user: {
      id: Buffer.from(params.userId, "utf8").toString("base64url"),
      name: params.email,
      displayName: params.displayName || params.email,
    },
    pubKeyCredParams: [
      { alg: -7, type: "public-key" }, // ES256 (P-256)
      { alg: -257, type: "public-key" }, // RS256
    ],
    timeout: 60_000,
    attestation: "none",
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "preferred",
    },
    excludeCredentials: (params.excludeCredentials ?? []).map((cred) => ({
      id: cred.id,
      type: "public-key" as const,
      ...(cred.transports ? { transports: cred.transports } : {}),
    })),
  };
}

export function buildAuthenticationOptions(params: {
  challenge: string;
  rpId: string;
  allowCredentials?: StoredWebAuthnCredentialDescriptor[];
}): PublicKeyCredentialRequestOptionsLike {
  return {
    challenge: params.challenge,
    rpId: params.rpId,
    timeout: 60_000,
    userVerification: "preferred",
    allowCredentials: (params.allowCredentials ?? []).map((cred) => ({
      id: cred.id,
      type: "public-key" as const,
      ...(cred.transports ? { transports: cred.transports } : {}),
    })),
  };
}

function constantTimeEqualsString(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function verifyClientDataJson(params: {
  clientDataJsonBase64Url: string;
  expectedType: "webauthn.create" | "webauthn.get";
  expectedChallenge: string;
  expectedOrigin: string;
}): { ok: true; clientDataBuf: Buffer } | { ok: false; error: string } {
  let clientDataBuf: Buffer;
  try {
    clientDataBuf = Buffer.from(params.clientDataJsonBase64Url, "base64url");
  } catch {
    return { ok: false, error: "Invalid base64url clientDataJSON" };
  }

  let parsed: { type?: unknown; challenge?: unknown; origin?: unknown; crossOrigin?: unknown };
  try {
    parsed = JSON.parse(clientDataBuf.toString("utf8"));
  } catch {
    return { ok: false, error: "Malformed clientDataJSON" };
  }

  if (parsed.type !== params.expectedType) {
    return { ok: false, error: "Unexpected WebAuthn ceremony type" };
  }
  if (typeof parsed.challenge !== "string" || !constantTimeEqualsString(parsed.challenge, params.expectedChallenge)) {
    return { ok: false, error: "WebAuthn challenge mismatch" };
  }
  if (typeof parsed.origin !== "string" || parsed.origin !== params.expectedOrigin) {
    return { ok: false, error: "WebAuthn origin mismatch" };
  }
  if (parsed.crossOrigin === true) {
    return { ok: false, error: "Cross-origin WebAuthn ceremonies are not permitted" };
  }

  return { ok: true, clientDataBuf };
}

function parseAuthenticatorDataHeader(authData: Buffer, expectedRpId: string): {
  valid: boolean;
  rpIdHashValid: boolean;
  flags: number;
  userPresent: boolean;
  userVerified: boolean;
  attestedCredentialDataIncluded: boolean;
  signCount: number;
  error?: string;
} {
  if (authData.byteLength < 37) {
    return {
      valid: false,
      rpIdHashValid: false,
      flags: 0,
      userPresent: false,
      userVerified: false,
      attestedCredentialDataIncluded: false,
      signCount: 0,
      error: "authenticatorData is shorter than 37 bytes",
    };
  }
  const rpIdHash = authData.subarray(0, 32);
  const expectedRpIdHash = crypto.createHash("sha256").update(expectedRpId, "utf8").digest();
  const rpIdHashValid = crypto.timingSafeEqual(rpIdHash, expectedRpIdHash);
  const flags = authData[32] ?? 0;
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  const attestedCredentialDataIncluded = (flags & 0x40) !== 0;
  const signCount = authData.readUInt32BE(33);

  return {
    valid: rpIdHashValid && userPresent,
    rpIdHashValid,
    flags,
    userPresent,
    userVerified,
    attestedCredentialDataIncluded,
    signCount,
    ...(rpIdHashValid ? {} : { error: "RP ID hash mismatch" }),
    ...(rpIdHashValid && !userPresent ? { error: "User presence flag not set" } : {}),
  };
}

/**
 * Minimal deterministic CBOR decoder sufficient for WebAuthn attestationObject & COSE keys.
 */
function decodeCborItem(buf: Buffer, offset: number): { value: unknown; nextOffset: number } {
  if (offset >= buf.byteLength) throw new Error("Unexpected end of CBOR buffer");
  const initial = buf[offset]!;
  const major = initial >> 5;
  const additional = initial & 0x1f;
  let pos = offset + 1;

  const readArg = (): number => {
    if (additional < 24) return additional;
    if (additional === 24) {
      if (pos + 1 > buf.byteLength) throw new Error("Truncated CBOR uint8");
      const val = buf[pos]!;
      pos += 1;
      return val;
    }
    if (additional === 25) {
      if (pos + 2 > buf.byteLength) throw new Error("Truncated CBOR uint16");
      const val = buf.readUInt16BE(pos);
      pos += 2;
      return val;
    }
    if (additional === 26) {
      if (pos + 4 > buf.byteLength) throw new Error("Truncated CBOR uint32");
      const val = buf.readUInt32BE(pos);
      pos += 4;
      return val;
    }
    throw new Error(`Unsupported CBOR additional info: ${additional}`);
  };

  if (major === 0) {
    return { value: readArg(), nextOffset: pos };
  }
  if (major === 1) {
    return { value: -1 - readArg(), nextOffset: pos };
  }
  if (major === 2) {
    const len = readArg();
    if (pos + len > buf.byteLength) throw new Error("Truncated CBOR bytes");
    return { value: buf.subarray(pos, pos + len), nextOffset: pos + len };
  }
  if (major === 3) {
    const len = readArg();
    if (pos + len > buf.byteLength) throw new Error("Truncated CBOR text");
    return { value: buf.subarray(pos, pos + len).toString("utf8"), nextOffset: pos + len };
  }
  if (major === 4) {
    const count = readArg();
    const arr: unknown[] = [];
    for (let i = 0; i < count; i++) {
      const item = decodeCborItem(buf, pos);
      arr.push(item.value);
      pos = item.nextOffset;
    }
    return { value: arr, nextOffset: pos };
  }
  if (major === 5) {
    const count = readArg();
    const map = new Map<string | number, unknown>();
    for (let i = 0; i < count; i++) {
      const k = decodeCborItem(buf, pos);
      pos = k.nextOffset;
      const v = decodeCborItem(buf, pos);
      pos = v.nextOffset;
      if (typeof k.value === "string" || typeof k.value === "number") {
        map.set(k.value, v.value);
      }
    }
    return { value: map, nextOffset: pos };
  }
  if (major === 7) {
    if (additional === 20) return { value: false, nextOffset: pos };
    if (additional === 21) return { value: true, nextOffset: pos };
    if (additional === 22) return { value: null, nextOffset: pos };
  }
  throw new Error(`Unsupported CBOR major type: ${major}`);
}

/**
 * Converts a COSE EC2 (ES256 / P-256) or RSA (RS256) public key map to DER SPKI bytes.
 */
function coseKeyToSpkiDer(coseMap: Map<string | number, unknown>): Buffer {
  const kty = coseMap.get(1);
  if (kty === 2) {
    // EC2 key (must be P-256 crv=1, ES256 alg=-7)
    const crv = coseMap.get(-1);
    const x = coseMap.get(-2);
    const y = coseMap.get(-3);
    if (crv !== 1 || !Buffer.isBuffer(x) || !Buffer.isBuffer(y)) {
      throw new Error("Unsupported EC2 COSE key curve or coordinates");
    }
    const keyObj = crypto.createPublicKey({
      key: {
        kty: "EC",
        crv: "P-256",
        x: x.toString("base64url"),
        y: y.toString("base64url"),
      },
      format: "jwk",
    });
    return keyObj.export({ format: "der", type: "spki" });
  }
  if (kty === 3) {
    // RSA key
    const n = coseMap.get(-1);
    const e = coseMap.get(-2);
    if (!Buffer.isBuffer(n) || !Buffer.isBuffer(e)) {
      throw new Error("Invalid RSA COSE key parameters");
    }
    const keyObj = crypto.createPublicKey({
      key: {
        kty: "RSA",
        n: n.toString("base64url"),
        e: e.toString("base64url"),
      },
      format: "jwk",
    });
    return keyObj.export({ format: "der", type: "spki" });
  }
  throw new Error(`Unsupported COSE key type: ${String(kty)}`);
}

/**
 * Verifies a WebAuthn registration response and extracts credentialId + SPKI public key.
 * Accepts either a pre-exported browser SPKI `publicKey` or a full CBOR `attestationObject`.
 */
export function verifyRegistrationResponse(params: {
  credentialId: string;
  clientDataJSON: string;
  attestationObject: string;
  publicKey?: string;
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRpId: string;
}): ParsedRegistrationResult {
  const clientDataCheck = verifyClientDataJson({
    clientDataJsonBase64Url: params.clientDataJSON,
    expectedType: "webauthn.create",
    expectedChallenge: params.expectedChallenge,
    expectedOrigin: params.expectedOrigin,
  });
  if (!clientDataCheck.ok) {
    throw new Error(clientDataCheck.error);
  }

  const attestationBuf = Buffer.from(params.attestationObject, "base64url");
  const decoded = decodeCborItem(attestationBuf, 0);
  if (!(decoded.value instanceof Map)) {
    throw new Error("attestationObject must be a CBOR map");
  }
  const authDataVal = decoded.value.get("authData");
  if (!Buffer.isBuffer(authDataVal)) {
    throw new Error("attestationObject missing authData");
  }

  const header = parseAuthenticatorDataHeader(authDataVal, params.expectedRpId);
  if (!header.valid) {
    throw new Error(header.error || "Invalid authenticatorData");
  }
  if (!header.attestedCredentialDataIncluded) {
    throw new Error("authenticatorData missing attested credential data");
  }

  // Layout after 37-byte header: [aaguid:16][credIdLen:2][credId:L][coseKey:...]
  if (authDataVal.byteLength < 55) {
    throw new Error("attestedCredentialData is truncated");
  }
  const credIdLen = authDataVal.readUInt16BE(53);
  const credIdEnd = 55 + credIdLen;
  if (authDataVal.byteLength <= credIdEnd) {
    throw new Error("attestedCredentialData missing public key bytes");
  }
  const extractedCredId = authDataVal.subarray(55, credIdEnd).toString("base64url");
  if (params.credentialId && extractedCredId !== params.credentialId) {
    throw new Error("Credential ID mismatch between envelope and authenticatorData");
  }

  const coseDecoded = decodeCborItem(authDataVal, credIdEnd);
  if (!(coseDecoded.value instanceof Map)) {
    throw new Error("COSE credentialPublicKey must be a CBOR map");
  }
  const spkiDer = coseKeyToSpkiDer(coseDecoded.value);

  if (params.publicKey) {
    const rawSpki = Buffer.from(params.publicKey, "base64url");
    const keyObj = crypto.createPublicKey({ key: rawSpki, format: "der", type: "spki" });
    const normalizedProvidedSpki = keyObj.export({ format: "der", type: "spki" });
    if (
      normalizedProvidedSpki.byteLength !== spkiDer.byteLength ||
      !crypto.timingSafeEqual(normalizedProvidedSpki, spkiDer)
    ) {
      throw new Error("Provided publicKey does not match attested COSE credential public key");
    }
  }

  return {
    credentialId: extractedCredId,
    publicKeySpkiBase64Url: spkiDer.toString("base64url"),
    signCount: header.signCount,
    rpIdHashValid: header.rpIdHashValid,
    userPresent: header.userPresent,
    userVerified: header.userVerified,
  };
}

/**
 * Verifies a WebAuthn authentication assertion signature against a stored SPKI public key.
 */
export function verifyAuthenticationAssertion(params: {
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
  storedPublicKeySpkiBase64Url: string;
  storedSignCount: number;
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRpId: string;
}): ParsedAssertionResult {
  const clientDataCheck = verifyClientDataJson({
    clientDataJsonBase64Url: params.clientDataJSON,
    expectedType: "webauthn.get",
    expectedChallenge: params.expectedChallenge,
    expectedOrigin: params.expectedOrigin,
  });
  if (!clientDataCheck.ok) {
    return {
      verified: false,
      newSignCount: params.storedSignCount,
      userPresent: false,
      userVerified: false,
      signCountAnomaly: false,
      error: clientDataCheck.error,
    };
  }

  const authDataBuf = Buffer.from(params.authenticatorData, "base64url");
  const signatureBuf = Buffer.from(params.signature, "base64url");
  const header = parseAuthenticatorDataHeader(authDataBuf, params.expectedRpId);
  if (!header.valid) {
    return {
      verified: false,
      newSignCount: header.signCount,
      userPresent: header.userPresent,
      userVerified: header.userVerified,
      signCountAnomaly: false,
      error: header.error || "Invalid authenticatorData",
    };
  }

  const clientDataHash = crypto.createHash("sha256").update(clientDataCheck.clientDataBuf).digest();
  const signedData = Buffer.concat([authDataBuf, clientDataHash]);

  let keyObj: crypto.KeyObject;
  try {
    const spkiBuf = Buffer.from(params.storedPublicKeySpkiBase64Url, "base64url");
    keyObj = crypto.createPublicKey({ key: spkiBuf, format: "der", type: "spki" });
  } catch {
    return {
      verified: false,
      newSignCount: header.signCount,
      userPresent: header.userPresent,
      userVerified: header.userVerified,
      signCountAnomaly: false,
      error: "Stored public key could not be parsed",
    };
  }

  let signatureValid = false;
  try {
    signatureValid = crypto.verify("sha256", signedData, keyObj, signatureBuf);
  } catch {
    signatureValid = false;
  }

  if (!signatureValid) {
    return {
      verified: false,
      newSignCount: header.signCount,
      userPresent: header.userPresent,
      userVerified: header.userVerified,
      signCountAnomaly: false,
      error: "Invalid WebAuthn assertion signature",
    };
  }

  const signCountAnomaly =
    (params.storedSignCount > 0 || header.signCount > 0) &&
    header.signCount <= params.storedSignCount;

  return {
    verified: !signCountAnomaly,
    newSignCount: header.signCount,
    userPresent: header.userPresent,
    userVerified: header.userVerified,
    signCountAnomaly,
    ...(signCountAnomaly ? { error: "Authenticator sign count did not advance" } : {}),
  };
}
