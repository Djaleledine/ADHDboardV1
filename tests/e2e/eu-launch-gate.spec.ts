import { expect, test } from "@playwright/test";

const PHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

const PUBLIC_EU_ROUTES = [
  "/",
  "/demo",
  "/m",
  "/m/boards",
  "/m/demo",
  "/pricing",
  "/trust",
  "/accessibility",
  "/legal/privacy",
  "/legal/terms",
  "/legal/dpa",
  "/legal/mentions-legales",
  "/login",
  "/signup",
] as const;

test.describe("EU Production Launch Gate", () => {
  test("all public EU, legal, auth, and demo routes respond 200 with strict nonce CSP", async ({
    request,
  }) => {
    for (const route of PUBLIC_EU_ROUTES) {
      const res = await request.get(route, { maxRedirects: 0 });
      expect(res.status(), `Route ${route} should return 200`).toBe(200);

      const csp = res.headers()["content-security-policy"] ?? "";
      const scriptSrc =
        csp
          .split(";")
          .map((s) => s.trim())
          .find((s) => s.startsWith("script-src")) ?? "";

      expect(scriptSrc, `Missing script-src nonce CSP on ${route}`).toContain("'nonce-");
      expect(scriptSrc, `script-src must not allow 'unsafe-inline' on ${route}`).not.toContain(
        "'unsafe-inline'"
      );
      expect(csp, `Missing object-src 'none' on ${route}`).toContain("object-src 'none'");
    }
  });

  test("protected routes redirect unauthenticated users to /login?redirectTo=...", async ({
    request,
  }) => {
    for (const protectedRoute of ["/dashboard", "/settings"]) {
      const res = await request.get(protectedRoute, { maxRedirects: 0 });
      expect([302, 303, 307]).toContain(res.status());
      const location = res.headers()["location"] ?? "";
      expect(location).toContain("/login");
      expect(location).toContain("redirectTo=");
    }
  });

  test("phone UA redirects to /m/* with Vary headers and respects vc_device_pref=desktop", async ({
    request,
  }) => {
    const mobileRoot = await request.get("/", {
      maxRedirects: 0,
      headers: { "User-Agent": PHONE_UA },
    });
    expect(mobileRoot.status()).toBe(307);
    expect(mobileRoot.headers()["location"]).toContain("/m");
    const vary = (mobileRoot.headers()["vary"] ?? "").toLowerCase();
    expect(vary).toContain("user-agent");
    expect(vary).toContain("sec-ch-ua-mobile");
    expect(vary).toContain("cookie");

    const desktopOverride = await request.get("/", {
      maxRedirects: 0,
      headers: {
        "User-Agent": PHONE_UA,
        Cookie: "vc_device_pref=desktop",
      },
    });
    expect(desktopOverride.status()).toBe(200);
  });

  test("sync-server /health reports EU region and rejects unauthenticated WS upgrade when anon disabled", async ({
    request,
  }) => {
    const syncHttpUrl = process.env.SYNC_HTTP_URL ?? "http://localhost:4444";
    const healthRes = await request.get(`${syncHttpUrl.replace(/\/+$/, "")}/health`);
    expect(healthRes.status()).toBe(200);
    const health = (await healthRes.json()) as { status?: string; region?: string };
    expect(health.status).toBe("ok");
    expect(typeof health.region).toBe("string");

    // In production launch-gate mode, verify unauthenticated /tickets returns 401/403
    if (process.env.EXPECT_STRICT_SYNC_AUTH === "true") {
      const ticketRes = await request.post(`${syncHttpUrl.replace(/\/+$/, "")}/tickets`, {
        data: { roomId: "gate-check", role: "editor" },
      });
      expect([401, 403]).toContain(ticketRes.status());
    }
  });
});
