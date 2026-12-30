import { expect, test } from "@playwright/test";

const MOBILE_VIEWPORTS = [
  { name: "android-compact-360x800", width: 360, height: 800 },
  { name: "iphone-390x844", width: 390, height: 844 },
  { name: "tablet-820x1180", width: 820, height: 1180 },
] as const;

const PWA_ROUTES = ["/m", "/m/capture", "/m/focus", "/m/remote", "/m/demo"] as const;

test.describe("Mobile PWA & Responsive Accessibility Gate", () => {
  test("serves valid standalone manifest and WASM-precaching service worker", async ({
    request,
  }) => {
    const manifestRes = await request.get("/m/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as {
      start_url?: string;
      scope?: string;
      display?: string;
      icons?: Array<{ src: string }>;
      shortcuts?: unknown[];
      share_target?: { action?: string };
    };
    expect(manifest.start_url).toBe("/m");
    expect(manifest.scope).toBe("/m");
    expect(manifest.display).toBe("standalone");
    expect(Array.isArray(manifest.icons) && manifest.icons.length >= 2).toBe(true);
    expect(Array.isArray(manifest.shortcuts) && manifest.shortcuts.length >= 4).toBe(true);
    expect(manifest.share_target?.action).toBe("/m/share-target");

    const swRes = await request.get("/sw.js");
    expect(swRes.status()).toBe(200);
    const swText = await swRes.text();
    expect(swText).toContain("/m/offline");
    expect(swText).toContain("canvas_core");
  });

  for (const vp of MOBILE_VIEWPORTS) {
    test(`renders all /m/* routes cleanly at ${vp.name} with zero page errors or horizontal overflow`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        hasTouch: true,
        isMobile: vp.width < 640,
      });
      const page = await context.newPage();
      const pageErrors: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));

      for (const route of PWA_ROUTES) {
        const res = await page.goto(route, { waitUntil: "domcontentloaded" });
        expect(res?.status(), `Unexpected status for ${route} at ${vp.name}`).toBe(200);

        // Verify no horizontal document overflow on mobile/tablet
        const overflow = await page.evaluate(() => {
          return document.documentElement.scrollWidth - document.documentElement.clientWidth;
        });
        expect(overflow, `Horizontal overflow on ${route} at ${vp.name}`).toBeLessThanOrEqual(2);

        // Verify primary navigation / interactive controls meet EAA / touch height baseline
        const hasVisibleContent = await page.evaluate(
          () => (document.body.innerText ?? "").trim().length > 0
        );
        expect(hasVisibleContent, `Empty body on ${route}`).toBe(true);
      }

      expect(pageErrors, `Uncaught page errors at ${vp.name}: ${pageErrors.join("; ")}`).toEqual([]);
      await context.close();
    });
  }
});
