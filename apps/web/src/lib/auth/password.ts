import crypto from "node:crypto";

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 256;

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SALT_BYTES = 16;
const KEY_BYTES = 64;
const SCRYPT_MAXMEM = 32 * 1024 * 1024;
const FORMAT_PREFIX = "$scrypt$";

export type PasswordValidationResult =
  | { valid: true }
  | { valid: false; code: "password_required" | "password_too_short" | "password_too_long"; message: string };

/**
 * Validates minimum EU/NIST password requirements (minimum 12 characters).
 */
export function validatePasswordStrength(plain: string): PasswordValidationResult {
  if (typeof plain !== "string" || plain.length === 0) {
    return {
      valid: false,
      code: "password_required",
      message: "Password is required",
    };
  }
  if (plain.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      code: "password_too_short",
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`,
    };
  }
  if (plain.length > MAX_PASSWORD_LENGTH) {
    return {
      valid: false,
      code: "password_too_long",
      message: `Password must not exceed ${MAX_PASSWORD_LENGTH} characters`,
    };
  }
  return { valid: true };
}

function scryptAsync(
  password: string,
  salt: Buffer,
  keylen: number,
  options: crypto.ScryptOptions
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, options, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(derivedKey);
    });
  });
}

/**
 * Hashes a plaintext password using pure Node.js `crypto.scrypt`
 * with a 16-byte random salt and parameters N=16384, r=8, p=1.
 *
 * Format: `$scrypt$N=16384,r=8,p=1$<salt-hex>$<derived-key-hex>`
 */
export async function hashPassword(plain: string): Promise<string> {
  const check = validatePasswordStrength(plain);
  if (!check.valid) {
    throw new Error(check.message);
  }
  const salt = crypto.randomBytes(SALT_BYTES);
  const derived = await scryptAsync(plain, salt, KEY_BYTES, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  });
  return `${FORMAT_PREFIX}N=${SCRYPT_N},r=${SCRYPT_R},p=${SCRYPT_P}$${salt.toString("hex")}$${derived.toString("hex")}`;
}

interface ParsedScryptHash {
  N: number;
  r: number;
  p: number;
  salt: Buffer;
  hash: Buffer;
}

function parseScryptHash(storedHash: string): ParsedScryptHash | null {
  if (typeof storedHash !== "string" || !storedHash.startsWith(FORMAT_PREFIX)) {
    return null;
  }
  const parts = storedHash.slice(FORMAT_PREFIX.length).split("$");
  if (parts.length !== 3) return null;

  const [paramsPart, saltHex, hashHex] = parts;
  if (!paramsPart || !saltHex || !hashHex) return null;
  if (!/^[0-9a-f]+$/i.test(saltHex) || saltHex.length % 2 !== 0) return null;
  if (!/^[0-9a-f]+$/i.test(hashHex) || hashHex.length % 2 !== 0) return null;

  const match = paramsPart.match(/^N=(\d+),r=(\d+),p=(\d+)$/);
  if (!match) return null;

  const N = Number(match[1]);
  const r = Number(match[2]);
  const p = Number(match[3]);

  // Guard against malformed or DoS-inducing cost parameters.
  if (
    !Number.isInteger(N) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    N < 1024 ||
    N > 1048576 ||
    (N & (N - 1)) !== 0 ||
    r < 1 ||
    r > 32 ||
    p < 1 ||
    p > 16
  ) {
    return null;
  }

  const salt = Buffer.from(saltHex, "hex");
  const hash = Buffer.from(hashHex, "hex");
  if (salt.byteLength < 8 || hash.byteLength < 16 || hash.byteLength > 128) {
    return null;
  }

  return { N, r, p, salt, hash };
}

/**
 * Constant-time verification of a plaintext password against a stored `$scrypt$` hash.
 * Always returns false on malformed hashes or mismatches without throwing.
 */
export async function verifyPassword(storedHash: string, plain: string): Promise<boolean> {
  if (typeof plain !== "string" || plain.length === 0 || plain.length > MAX_PASSWORD_LENGTH) {
    return false;
  }
  const parsed = parseScryptHash(storedHash);
  if (!parsed) {
    return false;
  }
  try {
    const estimatedMem = 128 * parsed.N * parsed.r + 1024 * 1024;
    const derived = await scryptAsync(plain, parsed.salt, parsed.hash.byteLength, {
      N: parsed.N,
      r: parsed.r,
      p: parsed.p,
      maxmem: Math.max(SCRYPT_MAXMEM, Math.min(estimatedMem * 2, 128 * 1024 * 1024)),
    });
    if (derived.byteLength !== parsed.hash.byteLength) {
      return false;
    }
    return crypto.timingSafeEqual(derived, parsed.hash);
  } catch {
    return false;
  }
}

// Pre-computed valid scrypt envelope used to equalize login latency when a user is not found.
const DUMMY_SALT_HEX = "00112233445566778899aabbccddeeff";
const DUMMY_HASH_HEX = "00".repeat(KEY_BYTES);
const DUMMY_SCRYPT_HASH = `${FORMAT_PREFIX}N=${SCRYPT_N},r=${SCRYPT_R},p=${SCRYPT_P}$${DUMMY_SALT_HEX}$${DUMMY_HASH_HEX}`;

/**
 * Runs a dummy scrypt computation to mitigate timing-based email enumeration on login.
 */
export async function consumeDummyPasswordCheck(plain: string): Promise<void> {
  await verifyPassword(DUMMY_SCRYPT_HASH, plain || "dummy-password-value");
}
