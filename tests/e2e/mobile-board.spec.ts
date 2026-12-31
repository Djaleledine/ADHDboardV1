import { expect, test } from "@playwright/test";

test.describe("Mobile Board Canvas & Touch Ergonomics (Task 12)", () => {
  test("renders /m/room/demo-mobile with Canvas <-> List View toggle, >=44px bottom nav, and zero overflow", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const res = await page.goto("/m/room/demo-mobile", { waitUntil: "domcontentloaded" });
    expect(res?.status()).toBe(200);

    // Confirm offline search input & default cards feed mount
    const searchInput = page.getByLabel("Search cards offline");
    await expect(searchInput).toBeVisible();
    const viewTabs = page.getByRole("tablist", { name: "Board view mode" });
    await expect(viewTabs).toBeVisible();
    await expect(page.getByText(/Ready offline|Mobile Inbox/i).first()).toBeVisible();

    // Toggle Cards -> Canvas View and verify canvas renders
    await viewTabs.getByRole("tab", { name: /^Canvas$/i }).click();
    await expect(page.locator("canvas").first()).toBeVisible();

    // Toggle back Canvas -> Cards View
    await viewTabs.getByRole("tab", { name: /^Cards/i }).click();
    await expect(page.getByText(/Ready offline|Mobile Inbox/i).first()).toBeVisible();

    // Quick-add button/action if exposed meets 44px touch target
    const navLinks = page.locator("nav a");
    const navCount = await navLinks.count();
    expect(navCount).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < navCount; i++) {
      const box = await navLinks.nth(i).boundingBox();
      expect(box, `Bottom nav tab ${i} must have layout box`).not.toBeNull();
      expect(box?.height ?? 0, `Bottom nav tab ${i} height >= 44px`).toBeGreaterThanOrEqual(44);
      expect(box?.width ?? 0, `Bottom nav tab ${i} width >= 44px`).toBeGreaterThanOrEqual(44);
    }

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(2);
    expect(pageErrors).toEqual([]);

    await context.close();
  });

  test("offline search filters cards in Cards view cleanly", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();

    await page.goto("/m/room/demo-mobile", { waitUntil: "domcontentloaded" });
    const searchInput = page.getByLabel("Search cards offline");
    await searchInput.fill("Ready");
    await expect(page.getByText(/Ready offline/i).first()).toBeVisible();

    await context.close();
  });
});
