const VIES_REST_ENDPOINT =
  "https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number";

export const DEFAULT_SELLER_COUNTRY = "FR";

/**
 * Standard EU VAT rates (%) by member-state code (Greece uses `EL` in VIES).
 */
export const EU_STANDARD_VAT_RATES: Readonly<Record<string, number>> = {
  AT: 20,
  BE: 21,
  BG: 20,
  CY: 19,
  CZ: 21,
  DE: 19,
  DK: 25,
  EE: 22,
  EL: 24,
  ES: 21,
  FI: 25.5,
  FR: 20,
  HR: 25,
  HU: 27,
  IE: 23,
  IT: 22,
  LT: 21,
  LU: 17,
  LV: 21,
  MT: 18,
  NL: 21,
  PL: 23,
  PT: 23,
  RO: 19,
  SE: 25,
  SI: 22,
  SK: 20,
  XI: 20, // Northern Ireland EU VAT prefix
};

/**
 * Strict per-country EU VAT number body patterns (after stripping the 2-letter prefix).
 */
const EU_VAT_BODY_PATTERNS: Readonly<Record<string, RegExp>> = {
  AT: /^U\d{8}$/,
  BE: /^[01]\d{9}$/,
  BG: /^\d{9,10}$/,
  CY: /^\d{8}[A-Z]$/,
  CZ: /^\d{8,10}$/,
  DE: /^\d{9}$/,
  DK: /^\d{8}$/,
  EE: /^\d{9}$/,
  EL: /^\d{9}$/,
  ES: /^[A-Z0-9]\d{7}[A-Z0-9]$/,
  FI: /^\d{8}$/,
  FR: /^[A-HJ-NP-Z0-9]{2}\d{9}$/,
  HR: /^\d{11}$/,
  HU: /^\d{8}$/,
  IE: /^(\d{7}[A-W]{1,2}|\d[A-Z+*]\d{5}[A-W])$/,
  IT: /^\d{11}$/,
  LT: /^(\d{9}|\d{12})$/,
  LU: /^\d{8}$/,
  LV: /^\d{11}$/,
  MT: /^\d{8}$/,
  NL: /^\d{9}B\d{2}$/,
  PL: /^\d{10}$/,
  PT: /^\d{9}$/,
  RO: /^\d{2,10}$/,
  SE: /^\d{12}$/,
  SI: /^\d{8}$/,
  SK: /^\d{10}$/,
  XI: /^(\d{9}|\d{12}|GD\d{3}|HA\d{3})$/,
};

export interface ParsedEuVatId {
  normalized: string;
  countryCode: string;
  vatNumber: string;
}

export interface VatValidationResult {
  valid: boolean;
  status: "valid" | "invalid_format" | "invalid_vies" | "vies_unavailable";
  normalizedVatId: string;
  countryCode: string | null;
  vatNumber: string | null;
  reverseChargeEligible: boolean;
  vatRatePercent: number;
  traderName?: string;
  traderAddress?: string;
  cached?: boolean;
  error?: string;
}

interface CacheEntry {
  result: VatValidationResult;
  expiresAt: number;
}

const VALID_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const INVALID_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const vatCache = new Map<string, CacheEntry>();

export function normalizeEuVatId(raw: string): string {
  return raw.toUpperCase().replace(/[\s.\-_/]+/g, "");
}

export function normalizeCountryCodeForVat(countryCode?: string | null): string {
  const cleaned = (countryCode ?? "").trim().toUpperCase();
  if (cleaned === "GR") return "EL";
  return cleaned;
}

export function getDomesticVatRate(countryCode?: string | null): number {
  const norm = normalizeCountryCodeForVat(countryCode);
  return EU_STANDARD_VAT_RATES[norm] ?? EU_STANDARD_VAT_RATES[DEFAULT_SELLER_COUNTRY] ?? 20;
}

export function isEuMemberCountry(countryCode?: string | null): boolean {
  const norm = normalizeCountryCodeForVat(countryCode);
  return Object.prototype.hasOwnProperty.call(EU_STANDARD_VAT_RATES, norm);
}

/**
 * Parses and strictly validates the format of an EU VAT ID.
 * Returns null if the country prefix is not EU/XI or the body fails the country regex.
 */
export function parseEuVatId(raw: string): ParsedEuVatId | null {
  if (typeof raw !== "string") return null;
  const normalized = normalizeEuVatId(raw);
  if (normalized.length < 4 || normalized.length > 20) return null;

  let countryCode = normalized.slice(0, 2);
  if (countryCode === "GR") {
    countryCode = "EL";
  }
  const body = normalized.slice(2);
  const pattern = EU_VAT_BODY_PATTERNS[countryCode];
  if (!pattern || !pattern.test(body)) {
    return null;
  }
  return {
    normalized: `${countryCode}${body}`,
    countryCode,
    vatNumber: body,
  };
}

export function clearVatValidationCache(): void {
  vatCache.clear();
}

/**
 * Validates an EU VAT ID against strict per-country syntax and the official EU VIES REST API.
 * NEVER silently grants 0% VAT on invalid format, VIES rejection, or upstream timeout/error.
 */
export async function validateEuVatId(
  rawVatId: string,
  options: {
    sellerCountry?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    skipCache?: boolean;
  } = {}
): Promise<VatValidationResult> {
  const sellerCountry = normalizeCountryCodeForVat(
    options.sellerCountry ?? process.env.BILLING_SELLER_COUNTRY ?? DEFAULT_SELLER_COUNTRY
  );
  const normalizedRaw = normalizeEuVatId(rawVatId || "");
  const parsed = parseEuVatId(normalizedRaw);

  if (!parsed) {
    return {
      valid: false,
      status: "invalid_format",
      normalizedVatId: normalizedRaw,
      countryCode: null,
      vatNumber: null,
      reverseChargeEligible: false,
      vatRatePercent: getDomesticVatRate(sellerCountry),
      error: "Invalid EU VAT ID format. Use a valid EU country prefix followed by the VAT number (e.g., FR12345678901 or DE123456789).",
    };
  }

  const cacheKey = `${sellerCountry}:${parsed.normalized}`;
  if (!options.skipCache) {
    const cached = vatCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.result, cached: true };
    }
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = Math.max(1000, Math.min(15_000, options.timeoutMs ?? 6000));

  let response: Response;
  try {
    response = await fetchFn(VIES_REST_ENDPOINT, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        countryCode: parsed.countryCode,
        vatNumber: parsed.vatNumber,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return {
      valid: false,
      status: "vies_unavailable",
      normalizedVatId: parsed.normalized,
      countryCode: parsed.countryCode,
      vatNumber: parsed.vatNumber,
      reverseChargeEligible: false,
      vatRatePercent: getDomesticVatRate(parsed.countryCode),
      error: "EU VIES verification service is temporarily unreachable. VAT reverse charge cannot be applied right now.",
    };
  }

  if (!response.ok) {
    return {
      valid: false,
      status: "vies_unavailable",
      normalizedVatId: parsed.normalized,
      countryCode: parsed.countryCode,
      vatNumber: parsed.vatNumber,
      reverseChargeEligible: false,
      vatRatePercent: getDomesticVatRate(parsed.countryCode),
      error: `EU VIES verification returned HTTP ${response.status}. VAT reverse charge cannot be applied right now.`,
    };
  }

  let data: {
    valid?: unknown;
    isValid?: unknown;
    name?: unknown;
    address?: unknown;
    userError?: unknown;
  };
  try {
    data = (await response.json()) as typeof data;
  } catch {
    return {
      valid: false,
      status: "vies_unavailable",
      normalizedVatId: parsed.normalized,
      countryCode: parsed.countryCode,
      vatNumber: parsed.vatNumber,
      reverseChargeEligible: false,
      vatRatePercent: getDomesticVatRate(parsed.countryCode),
      error: "EU VIES returned an unreadable response. Please retry shortly.",
    };
  }

  const isViesValid = data.valid === true || data.isValid === true;
  if (!isViesValid) {
    const result: VatValidationResult = {
      valid: false,
      status: "invalid_vies",
      normalizedVatId: parsed.normalized,
      countryCode: parsed.countryCode,
      vatNumber: parsed.vatNumber,
      reverseChargeEligible: false,
      vatRatePercent: getDomesticVatRate(parsed.countryCode),
      error: `EU VIES could not verify VAT ID ${parsed.normalized}. Reverse charge requires a valid cross-border EU VAT number.`,
    };
    if (!options.skipCache) {
      vatCache.set(cacheKey, { result, expiresAt: Date.now() + INVALID_CACHE_TTL_MS });
    }
    return result;
  }

  const isCrossBorder = parsed.countryCode !== sellerCountry;
  const result: VatValidationResult = {
    valid: true,
    status: "valid",
    normalizedVatId: parsed.normalized,
    countryCode: parsed.countryCode,
    vatNumber: parsed.vatNumber,
    reverseChargeEligible: isCrossBorder,
    vatRatePercent: isCrossBorder ? 0 : getDomesticVatRate(parsed.countryCode),
    ...(typeof data.name === "string" && data.name !== "---" ? { traderName: data.name } : {}),
    ...(typeof data.address === "string" && data.address !== "---"
      ? { traderAddress: data.address }
      : {}),
  };

  if (!options.skipCache) {
    vatCache.set(cacheKey, { result, expiresAt: Date.now() + VALID_CACHE_TTL_MS });
  }
  return result;
}
