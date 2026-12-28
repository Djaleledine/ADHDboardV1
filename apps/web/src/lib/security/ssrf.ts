import { promises as dns } from "node:dns";
import net from "node:net";

export interface DnsAddressRecord {
  address: string;
  family: number;
}

export type DnsLookupFn = (hostname: string) => Promise<DnsAddressRecord[]>;

export interface AssertSafeUrlOptions {
  allowPrivate?: boolean;
  allowOllamaLocal?: boolean;
  ollamaBaseUrl?: string;
  allowedOrigins?: readonly string[];
  dnsLookup?: DnsLookupFn;
}

export class SsrfBlockedError extends Error {
  public readonly code = "SSRF_BLOCKED";

  constructor(message: string) {
    super(message);
    this.name = "SsrfBlockedError";
  }
}

const BLOCKED_HOSTNAMES = new Set<string>([
  "metadata.google.internal",
  "metadata.goog",
  "metadata.azure.com",
  "169.254.169.254",
  "100.100.100.200",
]);

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const octets = parseIpv4Octets(ip);
  if (!octets) return true;
  const [a, b, c] = octets;

  if (a === 0) return true; // 0.0.0.0/8 (this host)
  if (a === 10) return true; // 10.0.0.0/8 (RFC 1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC 1918)
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF protocol / TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC 1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmarking)
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved/broadcast

  return false;
}

function expandIpv6Hextets(raw: string): number[] | null {
  const withoutZone = raw.split("%")[0]!.toLowerCase();
  let normalized = withoutZone;

  // Handle trailing dotted IPv4 segment (e.g. ::ffff:127.0.0.1)
  const lastColon = normalized.lastIndexOf(":");
  if (lastColon !== -1 && normalized.includes(".")) {
    const ipv4Part = normalized.slice(lastColon + 1);
    const octets = parseIpv4Octets(ipv4Part);
    if (!octets) return null;
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    normalized = `${normalized.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const doubleColonParts = normalized.split("::");
  if (doubleColonParts.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(":");
    const values: number[] = [];
    for (const token of tokens) {
      if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
      values.push(parseInt(token, 16));
    }
    return values;
  };

  const left = parseSide(doubleColonParts[0] ?? "");
  if (!left) return null;

  if (doubleColonParts.length === 1) {
    return left.length === 8 ? left : null;
  }

  const right = parseSide(doubleColonParts[1] ?? "");
  if (!right) return null;

  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;

  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function hextetsToIpv4(hi: number, lo: number): string {
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const hextets = expandIpv6Hextets(ip);
  if (!hextets) return true;

  const [h0, h1, h2, h3, h4, h5, h6, h7] = hextets as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];

  // Unspecified :: or loopback ::1
  const allZeroPrefix = h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0;
  if (allZeroPrefix && h6 === 0 && (h7 === 0 || h7 === 1)) {
    return true;
  }

  // IPv4-mapped IPv6 (::ffff:0:0/96) and IPv4-compatible (::/96)
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && (h5 === 0xffff || h5 === 0)) {
    return isPrivateOrReservedIpv4(hextetsToIpv4(h6, h7));
  }

  // IPv4-translated (::ffff:0:0:0/96)
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0xffff && h5 === 0) {
    return isPrivateOrReservedIpv4(hextetsToIpv4(h6, h7));
  }

  // NAT64 well-known prefix (64:ff9b::/96)
  if (h0 === 0x0064 && h1 === 0xff9b && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0) {
    return isPrivateOrReservedIpv4(hextetsToIpv4(h6, h7));
  }

  // 6to4 (2002::/16) — inspect embedded IPv4
  if (h0 === 0x2002) {
    return isPrivateOrReservedIpv4(hextetsToIpv4(h1, h2));
  }

  // Teredo (2001:0000::/32)
  if (h0 === 0x2001 && h1 === 0x0000) return true;

  // Documentation prefix (2001:db8::/32)
  if (h0 === 0x2001 && h1 === 0x0db8) return true;

  // Unique local address (fc00::/7)
  if ((h0 & 0xfe00) === 0xfc00) return true;

  // Link-local (fe80::/10) and deprecated site-local (fec0::/10)
  if ((h0 & 0xffc0) === 0xfe80 || (h0 & 0xffc0) === 0xfec0) return true;

  // Multicast (ff00::/8)
  if ((h0 & 0xff00) === 0xff00) return true;

  return false;
}

/**
 * Returns true if an IPv4 or IPv6 address belongs to loopback, private RFC 1918,
 * link-local/cloud metadata, CGNAT, ULA, multicast, or reserved space.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = ip.trim().replace(/^\[|\]$/g, "");
  const version = net.isIP(cleaned);
  if (version === 4) {
    return isPrivateOrReservedIpv4(cleaned);
  }
  if (version === 6) {
    return isPrivateOrReservedIpv6(cleaned);
  }
  // Treat unparseable values as unsafe
  return true;
}

function isLoopbackHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (normalized === "localhost" || normalized === "::1") return true;
  if (net.isIP(normalized) === 4) {
    const octets = parseIpv4Octets(normalized);
    return octets !== null && octets[0] === 127;
  }
  return false;
}

function matchesExplicitOrigin(parsed: URL, candidateOrigin: string | undefined): boolean {
  if (!candidateOrigin || !candidateOrigin.trim()) return false;
  try {
    const allowed = new URL(candidateOrigin.trim());
    if (allowed.protocol !== "http:" && allowed.protocol !== "https:") return false;
    return allowed.origin === parsed.origin;
  } catch {
    return false;
  }
}

async function defaultDnsLookup(hostname: string): Promise<DnsAddressRecord[]> {
  return dns.lookup(hostname, { all: true, verbatim: true });
}

/**
 * Validates that an outbound URL is safe against SSRF:
 * - Strictly allows only `http:` and `https:` schemes without embedded credentials.
 * - Blocks metadata hostnames and private/loopback/link-local/ULA IPv4 & IPv6 targets.
 * - Performs DNS resolution and inspects every returned address (defends against DNS rebinding).
 * - Optionally permits a server-admin-configured local Ollama base URL or explicit origins.
 */
export async function assertSafeExternalUrl(
  rawUrl: string,
  options: AssertSafeUrlOptions = {}
): Promise<URL> {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    throw new SsrfBlockedError("URL must be a non-empty string");
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new SsrfBlockedError("Invalid URL syntax");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SsrfBlockedError(`Blocked URL scheme: ${parsed.protocol}`);
  }

  if (parsed.username || parsed.password) {
    throw new SsrfBlockedError("URLs with embedded credentials are not allowed");
  }

  const rawHost = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!rawHost) {
    throw new SsrfBlockedError("URL hostname is empty");
  }

  if (BLOCKED_HOSTNAMES.has(rawHost) || rawHost.endsWith(".metadata.google.internal")) {
    throw new SsrfBlockedError(`Blocked metadata host: ${rawHost}`);
  }

  if (options.allowPrivate) {
    return parsed;
  }

  // Explicit admin allowlist check (exact origin match only)
  if (options.allowedOrigins) {
    for (const origin of options.allowedOrigins) {
      if (origin.trim() === "*") continue;
      if (matchesExplicitOrigin(parsed, origin)) {
        return parsed;
      }
    }
  }

  if (options.allowOllamaLocal) {
    const configuredOllama = options.ollamaBaseUrl ?? process.env.OLLAMA_BASE_URL;
    if (configuredOllama && matchesExplicitOrigin(parsed, configuredOllama)) {
      return parsed;
    }
    if (!configuredOllama && isLoopbackHost(rawHost)) {
      return parsed;
    }
  }

  if (rawHost === "localhost" || rawHost.endsWith(".localhost")) {
    throw new SsrfBlockedError(`Blocked loopback host: ${rawHost}`);
  }

  if (net.isIP(rawHost) !== 0) {
    if (isPrivateOrReservedIp(rawHost)) {
      throw new SsrfBlockedError(`Blocked private or reserved IP address: ${rawHost}`);
    }
    return parsed;
  }

  const lookup = options.dnsLookup ?? defaultDnsLookup;
  let records: DnsAddressRecord[];
  try {
    records = await lookup(rawHost);
  } catch {
    throw new SsrfBlockedError(`Unable to resolve hostname: ${rawHost}`);
  }

  if (!records.length) {
    throw new SsrfBlockedError(`Hostname resolved to no IP addresses: ${rawHost}`);
  }

  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new SsrfBlockedError(
        `Blocked host ${rawHost} resolving to private or reserved IP ${record.address}`
      );
    }
  }

  return parsed;
}

/**
 * Non-throwing wrapper for webhook URL validation.
 */
export async function isAllowedWebhookUrl(
  rawUrl: string,
  allowPrivate = process.env.ALLOW_PRIVATE_WEBHOOKS === "true",
  dnsLookup?: DnsLookupFn
): Promise<{ ok: boolean; reason?: string; url?: URL }> {
  try {
    const url = await assertSafeExternalUrl(rawUrl, { allowPrivate, dnsLookup });
    return { ok: true, url };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "Blocked webhook URL",
    };
  }
}
