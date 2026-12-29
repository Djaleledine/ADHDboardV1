import { expect, test } from "@playwright/test";

test.describe("Auth, Protected Routes & Pricing Flows (Task 5)", () => {
  test("/login and /signup render accessible auth forms with EU consent & 12-char guidance", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const loginRes = await page.goto("/login", { waitUntil: "domcontentloaded" });
    expect(loginRes?.status()).toBe(200);
    await expect(page.locator('input[type="email"]').first()).toBeVisible();
    await expect(page.locator('input[type="password"]').first()).toBeVisible();

    const signupRes = await page.goto("/signup", { waitUntil: "domcontentloaded" });
    expect(signupRes?.status()).toBe(200);
    await expect(page.locator('input[type="email"]').first()).toBeVisible();
    await expect(page.locator('input[type="password"]').first()).toBeVisible();

    // Verify password length + EU ToS consent validation happens cleanly client-side
    const emailInput = page.locator('input[type="email"]').first();
    const passInput = page.locator('input[type="password"]').first();
    await emailInput.fill("founder@example.eu");
    await passInput.fill("short");
    const submitBtn = page.locator('button[type="submit"]').first();
    await submitBtn.click();
    await expect(page.getByText(/12 characters/i).first()).toBeVisible();

    // 12+ char password without EU ToS checkbox triggers consent error
    await passInput.fill("Str0ngEuPassphrase!2026");
    await submitBtn.click();
    await expect(page.getByText(/Terms of Service|Privacy Policy/i).first()).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test("/verify renders cleanly without uncaught errors", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const res = await page.goto("/verify", { waitUntil: "domcontentloaded" });
    expect(res?.status()).toBe(200);
    expect(pageErrors).toEqual([]);
  });

  test("unauthenticated requests to /dashboard and /settings redirect to /login?redirectTo=...", async ({
    request,
  }) => {
    for (const protectedPath of ["/dashboard", "/settings", "/settings/billing", "/settings/privacy"]) {
      const res = await request.get(protectedPath, { maxRedirects: 0 });
      expect([302, 303, 307]).toContain(res.status());
      const location = res.headers()["location"] ?? "";
      expect(location).toContain("/login");
      expect(location).toContain("redirectTo=");
    }
  });

  test("/pricing toggles Monthly/Annual and Personal (TTC) / Business (HT / VIES)", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const res = await page.goto("/pricing", { waitUntil: "domcontentloaded" });
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: /Simple European Pricing/i })).toBeVisible();

    await page.getByRole("button", { name: /Annual/i }).click();
    await page.getByRole("button", { name: /Business \(HT \/ VIES\)/i }).click();
    await expect(page.getByText(/VIES|VAT/i).first()).toBeVisible();

    await page.getByRole("button", { name: /Personal \(TTC\)/i }).click();
    await page.getByRole("button", { name: /Monthly/i }).click();

    expect(pageErrors).toEqual([]);
  });
});
