import { expect, test } from "@playwright/test";

const PHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

const ANDROID_PHONE_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

test.describe("Mobile Auto-Redirect & Installable PWA Engine (Task 11)", () => {
  test("phone UA redirects /, /room/:id, and /demo?scenario=sales to /m/* with Vary headers", async ({
    request,
  }) => {
    const cases: Array<{ from: string; toPath: string; expectedQuery?: string; ua: string }> = [
      { from: "/", toPath: "/m", ua: PHONE_UA },
      { from: "/room/eu-demo-123", toPath: "/m/room/eu-demo-123", ua: ANDROID_PHONE_UA },
      {
        from: "/demo?scenario=sales",
        toPath: "/m/demo",
        expectedQuery: "scenario=sales",
        ua: PHONE_UA,
      },
    ];

    for (const c of cases) {
      const res = await request.get(c.from, {
        maxRedirects: 0,
        headers: { "User-Agent": c.ua },
      });
      expect(res.status(), `Expected 307 for ${c.from}`).toBe(307);
      const location = res.headers()["location"] ?? "";
      expect(location).toContain(c.toPath);
      if (c.expectedQuery) {
        expect(location).toContain(c.expectedQuery);
      }

      const vary = (res.headers()["vary"] ?? "").toLowerCase();
      expect(vary).toContain("user-agent");
      expect(vary).toContain("sec-ch-ua-mobile");
      expect(vary).toContain("cookie");
    }
  });

  test("vc_device_pref=desktop opts phone users out cleanly without redirect loops", async ({
    request,
  }) => {
    const res = await request.get("/", {
      maxRedirects: 0,
      headers: {
        "User-Agent": PHONE_UA,
        Cookie: "vc_device_pref=desktop",
      },
    });
    expect(res.status()).toBe(200);

    const demoRes = await request.get("/demo?scenario=sales", {
      maxRedirects: 0,
      headers: {
        "User-Agent": ANDROID_PHONE_UA,
        Cookie: "vc_device_pref=desktop",
      },
    });
    expect(demoRes.status()).toBe(200);
  });

  test("serves /m/manifest.webmanifest with shortcuts & share_target and valid /sw.js", async ({
    request,
  }) => {
    const manifestRes = await request.get("/m/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as {
      start_url?: string;
      scope?: string;
      display?: string;
      shortcuts?: Array<{ url?: string }>;
      share_target?: { action?: string; method?: string };
    };

    expect(manifest.start_url).toBe("/m");
    expect(manifest.scope).toBe("/m");
    expect(manifest.display).toBe("standalone");
    expect(manifest.shortcuts?.length).toBeGreaterThanOrEqual(4);
    expect(manifest.share_target?.action).toBe("/m/share-target");
    expect(manifest.share_target?.method?.toUpperCase()).toBe("POST");

    const swRes = await request.get("/sw.js");
    expect(swRes.status()).toBe(200);
    const swText = await swRes.text();
    expect(swText.length).toBeGreaterThan(200);
    expect(swText).toContain("/m/offline");
  });
});
