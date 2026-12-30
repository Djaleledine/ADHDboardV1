import { expect, test } from "@playwright/test";

test.describe("Mobile Companion, Capture, Focus & Share Target Flows (Task 13)", () => {
  test("renders /m/capture, /m/focus (Pomodoro & soundscapes), and /m/remote cleanly", async ({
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

    // Pocket Capture Studio
    const capRes = await page.goto("/m/capture", { waitUntil: "domcontentloaded" });
    expect(capRes?.status()).toBe(200);
    await expect(page.getByText(/Capture|Voice|Inbox/i).first()).toBeVisible();

    // Focus Studio (Pomodoro ring + soundscape modes)
    const focusRes = await page.goto("/m/focus", { waitUntil: "domcontentloaded" });
    expect(focusRes?.status()).toBe(200);
    await expect(page.getByRole("button", { name: /25m/i }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Brown/i }).first()).toBeVisible();
    await page.getByRole("button", { name: /15m/i }).first().click();

    // AMOLED Teleprompter / Remote
    const remoteRes = await page.goto("/m/remote", { waitUntil: "domcontentloaded" });
    expect(remoteRes?.status()).toBe(200);
    await expect(page.getByText(/EU Residency|Pricing|Security/i).first()).toBeVisible();

    expect(pageErrors).toEqual([]);
    await context.close();
  });

  test("/m/pair validates pairing code length before enabling submit", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();

    const res = await page.goto("/m/pair", { waitUntil: "domcontentloaded" });
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: /Pair with Desktop PC/i })).toBeVisible();

    const input = page.getByLabel(/Pairing code/i);
    const submitBtn = page.getByRole("button", { name: /Connect Companion/i });
    await expect(submitBtn).toBeDisabled();

    await input.fill("short");
    await expect(submitBtn).toBeDisabled();

    await input.fill("1234567890abcdef1234567890abcdef");
    await expect(submitBtn).toBeEnabled();

    await context.close();
  });

  test("POST /m/share-target responds 303 redirecting shared text to /m/capture?mode=note&shared=...", async ({
    request,
  }) => {
    const res = await request.post("/m/share-target", {
      maxRedirects: 0,
      form: {
        title: "EU RFP Note",
        text: "Follow up on Frankfurt data residency",
      },
    });
    expect(res.status()).toBe(303);
    const location = res.headers()["location"] ?? "";
    expect(location).toContain("/m/capture");
    expect(location).toContain("mode=note");
    expect(location).toContain("shared=");
  });
});
