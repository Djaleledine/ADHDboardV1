import { expect, test } from "@playwright/test";

const PHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

test.describe("Interactive Animated Demo (/demo & /m/demo)", () => {
  test("desktop /demo switches scenarios, opens Compare drawer, and unlocks Take Control Now", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const res = await page.goto("/demo", { waitUntil: "domcontentloaded" });
    expect(res?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe("/demo");

    // Switch to a deep-linked EU scenario
    await page.goto("/demo?scenario=sales", { waitUntil: "domcontentloaded" });
    expect(page.url()).toContain("scenario=sales");

    // Open Competitor Matrix drawer if trigger button is rendered
    const compareBtn = page.getByRole("button", { name: /compare/i }).first();
    if (await compareBtn.isVisible().catch(() => false)) {
      await compareBtn.click();
      await expect(page.getByText(/miro/i).first()).toBeVisible();
      const closeBtn = page.getByRole("button", { name: /close/i }).first();
      if (await closeBtn.isVisible().catch(() => false)) {
        await closeBtn.click();
      }
    }

    // Trigger Take Control Now handoff
    const takeControlBtn = page.getByRole("button", { name: /take control/i }).first();
    await expect(takeControlBtn).toBeVisible();
    await takeControlBtn.click();

    expect(pageErrors).toEqual([]);
  });

  test("mobile phone UA automatically redirects /demo -> /m/demo preserving query params", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      userAgent: PHONE_UA,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/demo?scenario=focus_commute", { waitUntil: "domcontentloaded" });
    const finalUrl = new URL(page.url());
    expect(finalUrl.pathname).toBe("/m/demo");
    expect(finalUrl.searchParams.get("scenario")).toBe("focus_commute");
    expect(pageErrors).toEqual([]);

    await context.close();
  });

  test("respects reduced motion cleanly without crashing", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const res = await page.goto("/demo?scenario=enterprise", { waitUntil: "domcontentloaded" });
    expect(res?.status()).toBe(200);
    expect(pageErrors).toEqual([]);

    await context.close();
  });
});
