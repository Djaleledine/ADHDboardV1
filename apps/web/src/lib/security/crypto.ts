import crypto from "node:crypto";

const CIPHER_VERSION = 1;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const KEY_BYTES = 32;
const HEADER_BYTES = 1 + IV_BYTES + AUTH_TAG_BYTES;

/**
 * Resolves a 32-byte AES-256-GCM key from either a 64-char hex string or a
 * base64-encoded 32-byte value. Throws if missing or invalid (never falls back
 * to a hardcoded secret).
 */
export function resolveEncryptionKey(keyInput?: string): Buffer {
  const raw = (keyInput ?? process.env.INTEGRATION_ENCRYPTION_KEY ?? "").trim();
  if (!raw) {
    throw new Error("INTEGRATION_ENCRYPTION_KEY must be configured (32-byte hex or base64)");
  }

  let key: Buffer;
  if (/^[0-9a-f]{64}$/i.test(raw)) {
    key = Buffer.from(raw, "hex");
  } else {
    key = Buffer.from(raw, "base64");
  }

  if (key.byteLength !== KEY_BYTES) {
    throw new Error(
      `INTEGRATION_ENCRYPTION_KEY must decode to exactly ${KEY_BYTES} bytes (got ${key.byteLength})`
    );
  }
  return key;
}

/**
 * Encrypts a UTF-8 secret using AES-256-GCM.
 * Binary envelope: [version:1][iv:12][authTag:16][ciphertext:N]
 */
export function encryptSecret(plaintext: string, keyInput?: string): Buffer {
  const key = resolveEncryptionKey(keyInput);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from([CIPHER_VERSION]), iv, authTag, ciphertext]);
}

/**
 * Decrypts a secret produced by `encryptSecret` using AES-256-GCM.
 * Rejects malformed envelopes or tampered auth tags / ciphertexts.
 */
export function decryptSecret(payload: Buffer | Uint8Array, keyInput?: string): string {
  const key = resolveEncryptionKey(keyInput);
  const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);

  if (buf.byteLength < HEADER_BYTES) {
    throw new Error("Encrypted payload is truncated or malformed");
  }
  const version = buf[0];
  if (version !== CIPHER_VERSION) {
    throw new Error(`Unsupported encrypted payload version: ${String(version)}`);
  }

  const iv = buf.subarray(1, 1 + IV_BYTES);
  const authTag = buf.subarray(1 + IV_BYTES, HEADER_BYTES);
  const ciphertext = buf.subarray(HEADER_BYTES);

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString("utf8");
}

/**
 * Encrypts a credential dictionary (OAuth tokens, API keys) as AES-256-GCM ciphertext.
 */
export function encryptCredentials(
  credentials: Record<string, string>,
  keyInput?: string
): Buffer {
  return encryptSecret(JSON.stringify(credentials), keyInput);
}

/**
 * Decrypts a credential dictionary stored with `encryptCredentials`.
 */
export function decryptCredentials(
  payload: Buffer | Uint8Array,
  keyInput?: string
): Record<string, string> {
  const json = decryptSecret(payload, keyInput);
  const parsed: unknown = JSON.parse(json);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Decrypted credentials payload must be a JSON object");
  }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof v === "string") {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Computes a lowercase hex HMAC-SHA256 digest.
 */
export function computeHmacSha256Hex(secret: string, input: string): string {
  return crypto.createHmac("sha256", secret).update(input, "utf8").digest("hex");
}

/**
 * Constant-time comparison between an expected HMAC-SHA256 hex digest and a provided string.
 */
export function verifyHmacSha256Hex(
  secret: string,
  input: string,
  providedHex: string
): boolean {
  if (!secret || !providedHex) return false;
  const cleaned = providedHex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(cleaned)) return false;
  const expected = crypto.createHmac("sha256", secret).update(input, "utf8").digest();
  const actual = Buffer.from(cleaned, "hex");
  if (expected.byteLength !== actual.byteLength) return false;
  return crypto.timingSafeEqual(expected, actual);
}

/**
 * Constant-time comparison for arbitrary strings (length-hiding via SHA-256).
 */
export function timingSafeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}
