import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { NextRequest } from "next/server";
import { GET as oidcCallbackGet } from "../../apps/web/src/app/api/auth/oidc/[provider]/callback/route";
import { GET as oidcStartGet } from "../../apps/web/src/app/api/auth/oidc/[provider]/route";
import { POST as aiCueDeckPost } from "../../apps/web/src/app/api/ai/cue-deck/route";
import { signSessionToken } from "../../apps/web/src/lib/auth/jwt";
import { OIDC_COOKIE_NAME, SESSION_COOKIE_NAME } from "../../apps/web/src/lib/auth/session";
import { decryptSecret, encryptSecret } from "../../apps/web/src/lib/security/crypto";
import { checkRateLimit, resetRateLimitStore } from "../../apps/web/src/lib/security/rate-limit";
import {
  buildCspHeader,
  generateNonce,
  middleware,
} from "../../apps/web/src/middleware";
import {
  buildSandboxSrcDoc,
  buildWorkerScript,
  tokenizeCode,
} from "../../apps/web/src/nodes/CodeCellNode";

const TEST_ENC_KEY = crypto.randomBytes(32).toString("hex");
const { publicKey: TEST_JWT_PUB, privateKey: TEST_JWT_PRIV } = crypto.generateKeyPairSync("ed25519");
const TEST_JWT_PUB_PEM = TEST_JWT_PUB.export({ type: "spki", format: "pem" }).toString();
const TEST_JWT_PRIV_PEM = TEST_JWT_PRIV.export({ type: "pkcs8", format: "pem" }).toString();

function extractCookieValue(setCookieHeader: string | null, name: string): string | null {
  if (!setCookieHeader) return null;
  const match = setCookieHeader.match(new RegExp(`${name}=([^;]+)`));
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

describe("Task 1 security hardening", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetRateLimitStore();
    process.env.INTEGRATION_ENCRYPTION_KEY = TEST_ENC_KEY;
    process.env.JWT_PUBLIC_KEY = TEST_JWT_PUB_PEM;
    process.env.JWT_PRIVATE_KEY = TEST_JWT_PRIV_PEM;
    process.env.GOOGLE_CLIENT_ID = "google-test-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "google-test-client-secret";
    delete process.env.DATABASE_URL;
    delete process.env.REDIS_URL;
    delete process.env.ALLOW_ANONYMOUS_AI_PROXY;
    delete process.env.OLLAMA_BASE_URL;
    delete process.env.AI_ALLOWED_BASE_URLS;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) delete process.env[key];
    }
    Object.assign(process.env, originalEnv);
  });

  it("enforces sliding-window rate limits per key and recovers after window elapses", async () => {
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < 10; i++) {
      const res = await checkRateLimit("ai:user-1", 10, 60_000, { nowMs: t0 + i * 100 });
      expect(res.allowed).toBe(true);
      expect(res.remaining).toBe(9 - i);
    }

    const blocked = await checkRateLimit("ai:user-1", 10, 60_000, { nowMs: t0 + 1_500 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.resetAt).toBe(t0 + 60_000);

    // Distinct key has its own independent bucket
    const otherUser = await checkRateLimit("ai:user-2", 10, 60_000, { nowMs: t0 + 1_500 });
    expect(otherUser.allowed).toBe(true);
    expect(otherUser.remaining).toBe(9);

    // Oldest slot expires after 60s window
    const recovered = await checkRateLimit("ai:user-1", 10, 60_000, { nowMs: t0 + 60_001 });
    expect(recovered.allowed).toBe(true);
  });

  it("seals OIDC cookie with AES-256-GCM and rejects 1-byte tampering with 403", async () => {
    const startReq = new Request("https://app.velocanvas.eu/api/auth/oidc/google?redirectTo=/dashboard");
    const startRes = await oidcStartGet(startReq, {
      params: Promise.resolve({ provider: "google" }),
    });
    expect(startRes.status).toBe(302);

    const cookieVal = extractCookieValue(startRes.headers.get("set-cookie"), OIDC_COOKIE_NAME);
    expect(cookieVal).toBeTruthy();

    // Sealed cookie decrypts to valid JSON containing nonce/state/codeVerifier
    const decrypted = JSON.parse(decryptSecret(Buffer.from(cookieVal!, "base64url"))) as {
      provider: string;
      state: string;
      nonce: string;
      codeVerifier: string;
    };
    expect(decrypted.provider).toBe("google");
    expect(decrypted.nonce.length).toBeGreaterThan(10);

    // Flip 1 byte in the sealed ciphertext envelope
    const rawBuf = Buffer.from(cookieVal!, "base64url");
    rawBuf[rawBuf.length - 1] = rawBuf[rawBuf.length - 1]! ^ 0x01;
    const tamperedCookie = rawBuf.toString("base64url");

    expect(() => decryptSecret(rawBuf)).toThrow();

    const cbReq = new Request(
      `https://app.velocanvas.eu/api/auth/oidc/google/callback?code=abc&state=${encodeURIComponent(decrypted.state)}`,
      {
        headers: {
          cookie: `${OIDC_COOKIE_NAME}=${encodeURIComponent(tamperedCookie)}`,
        },
      }
    );
    const cbRes = await oidcCallbackGet(cbReq, {
      params: Promise.resolve({ provider: "google" }),
    });
    expect(cbRes.status).toBe(403);
    const body = (await cbRes.json()) as { error: string };
    expect(body.error).toBe("tampered_oidc_state");
    expect(cbRes.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("rejects OIDC id_token with mismatched nonce via JWKS verification before issuing session", async () => {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const jwk = await exportJWK(publicKey);
    jwk.kid = "test-kid-1";
    jwk.use = "sig";
    jwk.alg = "RS256";

    const idTokenWithWrongNonce = await new SignJWT({
      sub: "google-user-42",
      email: "alice@example.eu",
      email_verified: true,
      name: "Alice",
      nonce: "WRONG-NONCE-VALUE",
    })
      .setProtectedHeader({ alg: "RS256", kid: "test-kid-1" })
      .setIssuer("https://accounts.google.com")
      .setAudience("google-test-client-id")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);

    globalThis.fetch = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url === "https://oauth2.googleapis.com/token") {
        return Response.json({ access_token: "tok", id_token: idTokenWithWrongNonce });
      }
      if (url === "https://www.googleapis.com/oauth2/v3/certs") {
        return Response.json({ keys: [jwk] });
      }
      throw new Error(`Unexpected fetch URL in test: ${url}`);
    }) as typeof fetch;

    const txState = "csrf-state-123";
    const sealed = encryptSecret(
      JSON.stringify({
        provider: "google",
        state: txState,
        codeVerifier: "pkce-verifier-123",
        nonce: "EXPECTED-NONCE-VALUE",
        redirectTo: "/dashboard",
        redirectUri: "https://app.velocanvas.eu/api/auth/oidc/google/callback",
        iat: Math.floor(Date.now() / 1000),
      })
    ).toString("base64url");

    const cbReq = new Request(
      `https://app.velocanvas.eu/api/auth/oidc/google/callback?code=code-1&state=${txState}`,
      {
        headers: {
          cookie: `${OIDC_COOKIE_NAME}=${encodeURIComponent(sealed)}`,
        },
      }
    );
    const cbRes = await oidcCallbackGet(cbReq, {
      params: Promise.resolve({ provider: "google" }),
    });

    expect(cbRes.status).toBe(401);
    const body = (await cbRes.json()) as { error: string };
    expect(body.error).toBe("oidc_nonce_mismatch");
    expect(cbRes.headers.get("set-cookie") ?? "").not.toContain(`${SESSION_COOKIE_NAME}=`);
  });

  it("gates /api/ai/cue-deck with session auth, rate limiting, EU Mistral default, and SSRF origin allowlist", async () => {
    // 1. Unauthenticated request returns 401
    const unauthRes = await aiCueDeckPost(
      new Request("https://app.velocanvas.eu/api/ai/cue-deck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "mistral", apiKey: "sk-test", brief: "Q1 roadmap" }),
      })
    );
    expect(unauthRes.status).toBe(401);

    // 2. ALLOW_ANONYMOUS_AI_PROXY=true is ignored in production
    const mutableEnv = process.env as Record<string, string | undefined>;
    mutableEnv.NODE_ENV = "production";
    process.env.ALLOW_ANONYMOUS_AI_PROXY = "true";
    const prodAnonRes = await aiCueDeckPost(
      new Request("https://app.velocanvas.eu/api/ai/cue-deck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "mistral", apiKey: "sk-test", brief: "Q1 roadmap" }),
      })
    );
    expect(prodAnonRes.status).toBe(401);
    mutableEnv.NODE_ENV = "test";
    delete process.env.ALLOW_ANONYMOUS_AI_PROXY;

    const sessionToken = await signSessionToken(
      {
        sub: "user-ai-1",
        email: "dev@velocanvas.eu",
        name: "Dev",
        orgId: "org-1",
        role: "owner",
        jti: crypto.randomUUID(),
      },
      { privateKeyPem: TEST_JWT_PRIV_PEM }
    );
    const authHeaders = {
      "Content-Type": "application/json",
      cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionToken)}`,
    };

    // 3. Rejects loopback Ollama without OLLAMA_BASE_URL
    const loopbackRes = await aiCueDeckPost(
      new Request("https://app.velocanvas.eu/api/ai/cue-deck", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          provider: "ollama",
          baseUrl: "http://127.0.0.1:11434",
          brief: "Security review",
        }),
      })
    );
    expect(loopbackRes.status).toBe(400);

    // 4. Rejects arbitrary external / metadata SSRF URLs
    const ssrfRes = await aiCueDeckPost(
      new Request("https://app.velocanvas.eu/api/ai/cue-deck", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          provider: "mistral",
          apiKey: "sk-test",
          baseUrl: "http://169.254.169.254/latest/meta-data",
          brief: "Security review",
        }),
      })
    );
    expect(ssrfRes.status).toBe(400);

    // 5. Omitting provider defaults to EU Mistral (api.mistral.ai)
    let capturedUrl = "";
    let capturedModel = "";
    process.env.AI_ALLOWED_BASE_URLS = "https://api.mistral.ai";
    globalThis.fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      capturedUrl =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const body = init?.body ? (JSON.parse(String(init.body)) as { model?: string }) : {};
      capturedModel = body.model ?? "";
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ cards: [], rules: [] }) } }],
      });
    }) as typeof fetch;

    const mistralRes = await aiCueDeckPost(
      new Request("https://app.velocanvas.eu/api/ai/cue-deck", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          apiKey: "sk-mistral-test",
          brief: "EU launch prep",
        }),
      })
    );
    expect(mistralRes.status).toBe(200);
    expect(capturedUrl).toBe("https://api.mistral.ai/v1/chat/completions");
    expect(capturedModel).toBe("mistral-small-latest");
    delete process.env.AI_ALLOWED_BASE_URLS;

    // 6. Remaining quota (7 left of 10) hits 429 on 11th request for same user
    for (let i = 0; i < 7; i++) {
      const res = await aiCueDeckPost(
        new Request("https://app.velocanvas.eu/api/ai/cue-deck", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            provider: "mistral",
            apiKey: "sk-test",
            baseUrl: "https://evil.example.com/v1",
            brief: "Rate limit check",
          }),
        })
      );
      expect(res.status).toBe(400);
    }

    const throttledRes = await aiCueDeckPost(
      new Request("https://app.velocanvas.eu/api/ai/cue-deck", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          provider: "mistral",
          apiKey: "sk-test",
          brief: "Should be 429",
        }),
      })
    );
    expect(throttledRes.status).toBe(429);
    expect(throttledRes.headers.get("retry-after")).toBeTruthy();
  });

  it("emits distinct per-request nonce CSP without 'unsafe-inline' in script-src", () => {
    const n1 = generateNonce();
    const n2 = generateNonce();
    expect(n1).not.toBe(n2);
    expect(Buffer.from(n1, "base64").byteLength).toBe(16);

    const csp = buildCspHeader(n1, {
      NEXT_PUBLIC_SYNC_WS_URL: "wss://sync.velocanvas.eu/rooms",
      NEXT_PUBLIC_SYNC_HTTP_URL: "https://sync.velocanvas.eu/health",
    });

    const scriptSrc = csp.split(";").find((d) => d.trim().startsWith("script-src")) ?? "";
    expect(scriptSrc).toContain(`'nonce-${n1}'`);
    expect(scriptSrc).toContain("'strict-dynamic'");
    expect(scriptSrc).toContain("'wasm-unsafe-eval'");
    expect(scriptSrc).not.toContain("'unsafe-inline'");

    const connectSrc = csp.split(";").find((d) => d.trim().startsWith("connect-src")) ?? "";
    expect(connectSrc).toContain("wss://sync.velocanvas.eu");
    expect(connectSrc).toContain("https://sync.velocanvas.eu");
    expect(connectSrc).not.toMatch(/\b(?:http|https|ws|wss):\s/);

    const r1 = middleware(new NextRequest("https://app.velocanvas.eu/login"));
    const r2 = middleware(new NextRequest("https://app.velocanvas.eu/login"));
    expect(r1.headers.get("x-nonce")).toBeTruthy();
    expect(r1.headers.get("x-nonce")).not.toBe(r2.headers.get("x-nonce"));
    expect(r1.headers.get("content-security-policy")).toContain(
      `'nonce-${r1.headers.get("x-nonce")}'`
    );
  });

  it("builds CodeCellNode Blob Web Worker srcdoc with 1000ms termination and zero allow-same-origin", () => {
    const srcDoc = buildSandboxSrcDoc("while(true){}</script><script>alert(1)", "run-1", 1000);
    expect(srcDoc).toContain("worker-src blob:");
    expect(srcDoc).toContain("default-src 'none'");
    expect(srcDoc).toContain("new Worker(workerUrl)");
    expect(srcDoc).toContain("worker.terminate()");
    expect(srcDoc).toContain("var timeoutMs = 1000;");
    expect(srcDoc).not.toContain("allow-same-origin");
    expect(srcDoc).not.toContain("</script><script>alert(1)");

    const workerScript = buildWorkerScript("console.log(2 + 2);");
    expect(workerScript).toContain("self.fetch = undefined;");
    expect(workerScript).toContain("self.XMLHttpRequest = undefined;");

    const sqlTokens = tokenizeCode("SELECT id FROM boards WHERE id = 1;", "sql");
    expect(sqlTokens.some((t) => t.kind === "keyword" && t.text === "SELECT")).toBe(true);
    expect(sqlTokens.some((t) => t.kind === "number" && t.text === "1")).toBe(true);

    const mermaidTokens = tokenizeCode("flowchart LR\n  A --> B", "mermaid");
    expect(mermaidTokens.some((t) => t.kind === "keyword" && t.text === "flowchart")).toBe(true);
    expect(mermaidTokens.some((t) => t.kind === "arrow" && t.text === "-->")).toBe(true);
  });
});
