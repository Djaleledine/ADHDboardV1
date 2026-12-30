import { NextResponse, type NextRequest } from "next/server";

export const SESSION_COOKIE_NAME = "vc_session";
export const DEVICE_PREF_COOKIE_NAME = "vc_device_pref";
export const MOBILE_VARY_HEADER = "User-Agent, Sec-CH-UA-Mobile, Cookie";

const EXCLUDED_REDIRECT_PREFIXES = [
  "/api",
  "/m",
  "/_next",
  "/wasm",
  "/legal",
  "/login",
  "/signup",
] as const;

const TABLET_UA_PATTERN =
  /\b(iPad|Tablet|PlayBook|Silk|Kindle|Nexus\s*(?:7|9|10)|SM-T\d+)\b/i;

const PHONE_UA_PATTERN =
  /\b(iPhone|iPod|Windows Phone|webOS|BlackBerry|IEMobile|Opera Mini|Mobile Safari)\b/i;

const ANDROID_UA_PATTERN = /\bAndroid\b/i;
const MOBILE_TOKEN_PATTERN = /\bMobile\b/i;

export interface RequestLike {
  url: string;
  headers: Headers;
}

/**
 * Parses a raw `Cookie` header into decoded key/value pairs (Edge-safe).
 */
export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawValue);
    } catch {
      out[key] = rawValue;
    }
  }
  return out;
}

/**
 * Generates a 16-byte cryptographic base64 nonce using Web Crypto (Edge-safe).
 */
export function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

function extractAllowedOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "*") return null;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol !== "http:" &&
      parsed.protocol !== "https:" &&
      parsed.protocol !== "ws:" &&
      parsed.protocol !== "wss:"
    ) {
      return null;
    }
    if (parsed.username || parsed.password) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Builds the strict per-request nonce Content-Security-Policy header value.
 * Zero `'unsafe-inline'` in `script-src` and scoped `connect-src` origins only.
 */
export function buildCspHeader(
  nonce: string,
  env: Record<string, string | undefined> = process.env
): string {
  const connectOrigins = new Set<string>(["'self'"]);
  const candidateVars = [
    env.NEXT_PUBLIC_SYNC_WS_URL,
    env.NEXT_PUBLIC_SYNC_HTTP_URL,
    env.NEXT_PUBLIC_EU_S3_ORIGIN,
    env.NEXT_PUBLIC_LIVEKIT_URL,
    env.NEXT_PUBLIC_ZOOM_ORIGIN,
  ];
  for (const candidate of candidateVars) {
    const origin = extractAllowedOrigin(candidate);
    if (origin) {
      connectOrigins.add(origin);
    }
  }

  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'`,
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    `connect-src ${Array.from(connectOrigins).join(" ")}`,
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

function isExcludedPath(pathname: string): boolean {
  for (const prefix of EXCLUDED_REDIRECT_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return true;
    }
  }
  return false;
}

/**
 * Maps redirect-eligible desktop routes to their `/m/*` mobile PWA equivalents.
 * Returns `null` for routes that must never be redirected.
 */
export function resolveMobileRedirectPath(pathname: string): string | null {
  if (isExcludedPath(pathname)) return null;

  if (pathname === "/") return "/m";
  if (pathname === "/demo" || pathname === "/demo/") return "/m/demo";
  if (pathname === "/dashboard" || pathname === "/dashboard/") return "/m/boards";

  const roomMatch = pathname.match(/^\/room\/([^/]+)\/?$/);
  if (roomMatch?.[1]) {
    return `/m/room/${roomMatch[1]}`;
  }

  return null;
}

function isPhoneUserAgent(userAgent: string): boolean {
  if (!userAgent) return false;
  if (TABLET_UA_PATTERN.test(userAgent)) return false;
  if (PHONE_UA_PATTERN.test(userAgent)) return true;
  if (ANDROID_UA_PATTERN.test(userAgent) && MOBILE_TOKEN_PATTERN.test(userAgent)) {
    return true;
  }
  return false;
}

/**
 * Deterministically decides whether a request should be redirected to the `/m/*`
 * mobile PWA. Respects `vc_device_pref=desktop` (no redirect) and
 * `vc_device_pref=mobile` (force redirect on mapped routes), excludes tablets/iPads,
 * and never redirects excluded prefixes (`/api`, `/m`, `/_next`, `/wasm`, `/legal`,
 * `/login`, `/signup`).
 */
export function shouldRedirectToMobile(req: RequestLike): boolean {
  let pathname: string;
  try {
    pathname = new URL(req.url).pathname;
  } catch {
    return false;
  }

  if (resolveMobileRedirectPath(pathname) === null) {
    return false;
  }

  const cookies = parseCookies(req.headers.get("cookie"));
  const devicePref = (cookies[DEVICE_PREF_COOKIE_NAME] ?? "").trim().toLowerCase();
  if (devicePref === "desktop") {
    return false;
  }
  if (devicePref === "mobile") {
    return true;
  }

  const userAgent = req.headers.get("user-agent") ?? "";
  if (TABLET_UA_PATTERN.test(userAgent)) {
    return false;
  }

  const secChMobile = (req.headers.get("sec-ch-ua-mobile") ?? "").trim();
  if (secChMobile === "?1") {
    return true;
  }

  return isPhoneUserAgent(userAgent);
}

/**
 * Returns `true` when `pathname` requires an authenticated `vc_session` cookie.
 */
export function isProtectedRoute(pathname: string): boolean {
  if (pathname === "/dashboard" || pathname === "/dashboard/") return true;
  if (pathname === "/settings" || pathname.startsWith("/settings/")) return true;
  return false;
}

export const SANDBOX_CODE_RUNNER_PATH = "/sandbox/code-runner.html";
export const SANDBOX_RUNNER_CSP =
  "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'none'; connect-src 'none'; img-src 'none'; frame-ancestors 'self';";

function appendVary(headers: Headers, value: string): void {
  const existing = headers.get("vary") ?? "";
  const tokens = new Set(
    existing
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  const toAdd = value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const merged = existing
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const item of toAdd) {
    if (!tokens.has(item.toLowerCase())) {
      tokens.add(item.toLowerCase());
      merged.push(item);
    }
  }
  if (merged.length > 0) {
    headers.set("Vary", merged.join(", "));
  }
}

export function middleware(req: NextRequest): NextResponse {
  const url = req.nextUrl;
  const pathname = url.pathname;

  // 0. Dedicated strict isolated CSP for the opaque-origin sandbox code runner iframe.
  if (pathname === SANDBOX_CODE_RUNNER_PATH) {
    const response = NextResponse.next();
    response.headers.set("Content-Security-Policy", SANDBOX_RUNNER_CSP);
    response.headers.set("X-Frame-Options", "SAMEORIGIN");
    response.headers.set("X-Content-Type-Options", "nosniff");
    return response;
  }

  const nonce = generateNonce();
  const csp = buildCspHeader(nonce);
  const mobileTargetPath = resolveMobileRedirectPath(pathname);

  // 1. Automatic mobile phone redirect (307 preserving query string).
  if (mobileTargetPath && shouldRedirectToMobile(req)) {
    const redirectUrl = url.clone();
    redirectUrl.pathname = mobileTargetPath;
    const response = NextResponse.redirect(redirectUrl, 307);
    response.headers.set("x-nonce", nonce);
    response.headers.set("Content-Security-Policy", csp);
    appendVary(response.headers, MOBILE_VARY_HEADER);
    return response;
  }

  // 2. Auth guard for protected routes (/dashboard, /settings/*).
  if (isProtectedRoute(pathname)) {
    const cookies = parseCookies(req.headers.get("cookie"));
    const sessionCookie = cookies[SESSION_COOKIE_NAME]?.trim() ?? "";
    if (!sessionCookie) {
      const loginUrl = url.clone();
      loginUrl.pathname = "/login";
      loginUrl.search = "";
      loginUrl.searchParams.set("redirectTo", `${pathname}${url.search}`);
      const response = NextResponse.redirect(loginUrl, 307);
      response.headers.set("x-nonce", nonce);
      response.headers.set("Content-Security-Policy", csp);
      appendVary(response.headers, MOBILE_VARY_HEADER);
      return response;
    }
  }

  // 3. Forward nonce to Server Components and emit strict per-request CSP.
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  response.headers.set("x-nonce", nonce);
  response.headers.set("Content-Security-Policy", csp);
  if (mobileTargetPath !== null) {
    appendVary(response.headers, MOBILE_VARY_HEADER);
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?|wasm|webmanifest)$).*)",
  ],
};
