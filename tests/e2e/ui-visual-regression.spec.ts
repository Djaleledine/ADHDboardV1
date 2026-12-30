import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop-1280x800", width: 1280, height: 800, path: "/" },
  { name: "tablet-820x1180", width: 820, height: 1180, path: "/" },
  { name: "mobile-390x844", width: 390, height: 844, path: "/m" },
] as const;

test.describe("Unified Design Tokens, Responsive Overflow & Dev Inspector (Task 8)", () => {
  test("exports semantic --vc-* CSS variables and switches dark/light/amoled cleanly", async ({
    page,
  }) => {
    const res = await page.goto("/", { waitUntil: "domcontentloaded" });
    expect(res?.status()).toBe(200);

    const baseTokens = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      return {
        bg: style.getPropertyValue("--vc-bg").trim(),
        surface: style.getPropertyValue("--vc-surface").trim(),
        text: style.getPropertyValue("--vc-text").trim(),
        accent: style.getPropertyValue("--vc-accent").trim(),
      };
    });
    expect(baseTokens.bg.length).toBeGreaterThan(0);
    expect(baseTokens.surface.length).toBeGreaterThan(0);
    expect(baseTokens.text.length).toBeGreaterThan(0);
    expect(baseTokens.accent.length).toBeGreaterThan(0);

    // Toggle html.light and html.amoled classes and verify --vc-bg responds
    const lightBg = await page.evaluate(() => {
      document.documentElement.classList.remove("dark", "amoled");
      document.documentElement.classList.add("light");
      return getComputedStyle(document.documentElement).getPropertyValue("--vc-bg").trim();
    });
    expect(lightBg.length).toBeGreaterThan(0);
    expect(lightBg).not.toBe(baseTokens.bg);

    const amoledBg = await page.evaluate(() => {
      document.documentElement.classList.remove("light");
      document.documentElement.classList.add("dark", "amoled");
      return getComputedStyle(document.documentElement).getPropertyValue("--vc-bg").trim();
    });
    expect(amoledBg.length).toBeGreaterThan(0);
  });

  test("?devui=1 opens UiDevInspector overlay with FPS/DOM telemetry & theme controls", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const res = await page.goto("/?devui=1", { waitUntil: "domcontentloaded" });
    expect(res?.status()).toBe(200);

    await expect(page.getByText(/FPS/i).first()).toBeVisible();
    await expect(page.getByText(/DOM/i).first()).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  for (const vp of VIEWPORTS) {
    test(`has zero horizontal overflow at ${vp.name} (${vp.path})`, async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
      });
      const page = await context.newPage();
      const pageErrors: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));

      const res = await page.goto(vp.path, { waitUntil: "domcontentloaded" });
      expect(res?.status()).toBe(200);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow, `Horizontal overflow at ${vp.name}`).toBeLessThanOrEqual(2);
      expect(pageErrors).toEqual([]);
      await context.close();
    });
  }
});
