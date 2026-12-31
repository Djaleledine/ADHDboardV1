import { expect, test } from "@playwright/test";

test.describe("Scroll behavior, fonts, shared header, and trust page", () => {
  for (const route of ["/", "/pricing", "/trust", "/legal/privacy"]) {
    test(`scrolls vertically with mouse wheel on ${route} (desktop)`, async ({ page, context }) => {
      await context.addCookies([
        {
          name: "vc_device_pref",
          value: "desktop",
          domain: "localhost",
          path: "/",
        },
      ]);
      await page.setViewportSize({ width: 1280, height: 600 });
      await page.goto(route, { waitUntil: "domcontentloaded" });

      const initialScroll = await page.evaluate(() => window.scrollY);
      await page.mouse.move(640, 300);
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(250);
      const afterWheel = await page.evaluate(() => window.scrollY);

      expect(afterWheel).toBeGreaterThan(initialScroll);
    });
  }

  test("keeps canvas viewport locked strictly on /room routes", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/room/sandbox-scroll-test", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".vc-canvas-lock", { timeout: 10000 });

    const bodyOverflow = await page.evaluate(() => getComputedStyle(document.body).overflow);
    expect(bodyOverflow).toBe("hidden");
  });
});
