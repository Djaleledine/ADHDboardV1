import { createPublicKey, createPrivateKey, sign, verify } from "node:crypto";
import type { EnterpriseFeature, RawEnterpriseFeature } from "./types.js";

const LICENSE_PREFIX = "vc_ee_v1";
const RENEWAL_WARNING_SECONDS = 30 * 24 * 60 * 60;

export interface EnterpriseLicensePayload {
  licenseId: string;
  orgId: string;
  orgName: string;
  features: EnterpriseFeature[];
  maxSeats: number;
  issuedAt: number;
  expiresAt: number;
}

export interface LicenseVerificationResult {
  valid: boolean;
  reason?: string;
  payload?: EnterpriseLicensePayload;
  features: EnterpriseFeature[];
  expiringSoon: boolean;
  daysRemaining: number;
  warning?: string;
}

function normalizeFeatureFlag(raw: string): EnterpriseFeature | null {
  if (raw === "saml") return "saml";
  if (raw === "scim") return "scim";
  if (raw === "audit_siem" || raw === "audit") return "audit_siem";
  return null;
}

function normalizeFeatures(input: unknown): EnterpriseFeature[] | null {
  if (!Array.isArray(input)) return null;
  const out = new Set<EnterpriseFeature>();
  for (const item of input) {
    if (typeof item !== "string") return null;
    const normalized = normalizeFeatureFlag(item);
    if (!normalized) return null;
    out.add(normalized);
  }
  return Array.from(out);
}

/**
 * Verifies an offline Ed25519-signed VeloCanvas Enterprise license key.
 * Format: `vc_ee_v1.<base64url-json-payload>.<base64url-ed25519-signature>`.
 */
export function verifyEnterpriseLicense(
  licenseKey: string,
  publicKeyPem: string,
  nowSec: number = Math.floor(Date.now() / 1000)
): LicenseVerificationResult {
  const fail = (reason: string): LicenseVerificationResult => ({
    valid: false,
    reason,
    features: [],
    expiringSoon: false,
    daysRemaining: 0,
  });

  if (!licenseKey || typeof licenseKey !== "string") {
    return fail("missing_license_key");
  }
  if (!publicKeyPem || typeof publicKeyPem !== "string") {
    return fail("missing_public_key");
  }

  const trimmed = licenseKey.trim();
  const parts = trimmed.split(".");
  if (parts.length !== 3) {
    return fail("malformed_license_format");
  }

  const [prefix, payloadSegment, sigSegment] = parts;
  if (prefix !== LICENSE_PREFIX || !payloadSegment || !sigSegment) {
    return fail("invalid_license_prefix");
  }
  if (!/^[A-Za-z0-9_-]+$/.test(payloadSegment) || !/^[A-Za-z0-9_-]+$/.test(sigSegment)) {
    return fail("invalid_license_encoding");
  }

  let payloadBytes: Buffer;
  let signatureBytes: Buffer;
  try {
    payloadBytes = Buffer.from(payloadSegment, "base64url");
    signatureBytes = Buffer.from(sigSegment, "base64url");
  } catch {
    return fail("invalid_base64url");
  }

  if (signatureBytes.length !== 64) {
    return fail("invalid_signature_length");
  }

  let signatureValid = false;
  try {
    const keyObj = createPublicKey(publicKeyPem);
    if (keyObj.asymmetricKeyType !== "ed25519") {
      return fail("invalid_key_type");
    }
    signatureValid = verify(null, payloadBytes, keyObj, signatureBytes);
  } catch {
    return fail("invalid_public_key");
  }

  if (!signatureValid) {
    return fail("invalid_signature");
  }

  let raw: unknown;
  try {
    raw = JSON.parse(payloadBytes.toString("utf8"));
  } catch {
    return fail("invalid_payload_json");
  }

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return fail("invalid_payload_object");
  }

  const obj = raw as Record<string, unknown>;
  const features = normalizeFeatures(obj.features);
  if (
    typeof obj.licenseId !== "string" ||
    !obj.licenseId ||
    typeof obj.orgId !== "string" ||
    !obj.orgId ||
    typeof obj.orgName !== "string" ||
    !obj.orgName ||
    !features ||
    typeof obj.maxSeats !== "number" ||
    !Number.isInteger(obj.maxSeats) ||
    obj.maxSeats < 1 ||
    typeof obj.issuedAt !== "number" ||
    !Number.isFinite(obj.issuedAt) ||
    typeof obj.expiresAt !== "number" ||
    !Number.isFinite(obj.expiresAt)
  ) {
    return fail("invalid_payload_claims");
  }

  if (obj.issuedAt > nowSec + 300) {
    return fail("license_not_yet_valid");
  }

  if (obj.expiresAt <= nowSec) {
    return {
      valid: false,
      reason: "license_expired",
      features: [],
      expiringSoon: false,
      daysRemaining: 0,
      payload: {
        licenseId: obj.licenseId,
        orgId: obj.orgId,
        orgName: obj.orgName,
        features,
        maxSeats: obj.maxSeats,
        issuedAt: obj.issuedAt,
        expiresAt: obj.expiresAt,
      },
    };
  }

  const remainingSec = obj.expiresAt - nowSec;
  const daysRemaining = Math.ceil(remainingSec / 86_400);
  const expiringSoon = remainingSec <= RENEWAL_WARNING_SECONDS;

  return {
    valid: true,
    payload: {
      licenseId: obj.licenseId,
      orgId: obj.orgId,
      orgName: obj.orgName,
      features,
      maxSeats: obj.maxSeats,
      issuedAt: obj.issuedAt,
      expiresAt: obj.expiresAt,
    },
    features,
    expiringSoon,
    daysRemaining,
    warning: expiringSoon
      ? `VeloCanvas Enterprise license expires in ${daysRemaining} day(s). Contact support to renew.`
      : undefined,
  };
}

/**
 * Signs an enterprise license payload with an Ed25519 private key PEM.
 * Intended for license issuance tooling and verification tests.
 */
export function signEnterpriseLicense(
  payload: Omit<EnterpriseLicensePayload, "features"> & { features: RawEnterpriseFeature[] },
  privateKeyPem: string
): string {
  const normalizedFeatures = normalizeFeatures(payload.features);
  if (!normalizedFeatures) {
    throw new Error("Invalid enterprise feature flag in license payload");
  }
  const canonical: EnterpriseLicensePayload = {
    ...payload,
    features: normalizedFeatures,
  };
  const payloadBytes = Buffer.from(JSON.stringify(canonical), "utf8");
  const keyObj = createPrivateKey(privateKeyPem);
  if (keyObj.asymmetricKeyType !== "ed25519") {
    throw new Error("License signing key must be Ed25519");
  }
  const signature = sign(null, payloadBytes, keyObj);
  return `${LICENSE_PREFIX}.${payloadBytes.toString("base64url")}.${signature.toString("base64url")}`;
}

export function hasLicenseFeature(
  result: LicenseVerificationResult,
  feature: EnterpriseFeature | "audit"
): boolean {
  if (!result.valid) return false;
  const target = normalizeFeatureFlag(feature);
  return target !== null && result.features.includes(target);
}
