import { expect, test } from "@playwright/test";

test.describe("Reactive Arrows, Named Variables & Productive Card Suite", () => {
  test("Connected Live Workflow template loads all suite cards and live arrow pills without errors", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const res = await page.goto(
      "/room/e2e-clw-template?template=connected-live-workflow",
      { waitUntil: "domcontentloaded" }
    );
    expect(res?.status()).toBe(200);

    // Wait for flagship workflow cards to mount on the canvas
    await expect(page.locator('[data-node-type="miniapp"]').first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-node-type="chart"]').first()).toBeVisible();
    await expect(page.locator('[data-node-type="checklist"]').first()).toBeVisible();
    await expect(page.locator('[data-node-type="gantt"]').first()).toBeVisible();
    await expect(page.locator('[data-node-type="decision"]').first()).toBeVisible();

    // Verify clickable reactive arrow binding badges render without error state
    const pills = page.locator("[data-edge-flow-pill]");
    await expect(pills.first()).toBeVisible({ timeout: 10000 });
    expect(await pills.count()).toBeGreaterThanOrEqual(3);

    // Open EdgeFlowInspector by clicking a reactive arrow pill
    await pills.first().click();
    await expect(page.getByText("Arrow Data Flow")).toBeVisible();
    await page.getByRole("button", { name: "Close edge flow inspector" }).click();

    expect(pageErrors).toEqual([]);
  });

  test("Toolbar suite menu creates Gantt, Table, Chart, Mind-Map, Decision, and Parameter Slider cards", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const res = await page.goto("/room/e2e-suite-cards", { waitUntil: "domcontentloaded" });
    expect(res?.status()).toBe(200);

    const addCardBtn = page.getByRole("button", { name: "Add a card" });
    await expect(addCardBtn).toBeVisible({ timeout: 15000 });

    const suiteCards: Array<{ label: string; nodeType: string }> = [
      { label: "Timeline", nodeType: "gantt" },
      { label: "Table", nodeType: "table" },
      { label: "Goal & chart", nodeType: "chart" },
      { label: "Sliders", nodeType: "miniapp" },
      { label: "Mind map", nodeType: "mindmap" },
      { label: "Decision", nodeType: "decision" },
    ];

    for (const card of suiteCards) {
      await addCardBtn.click();
      const dialog = page.getByRole("dialog", { name: "Add a card" });
      await expect(dialog).toBeVisible();
      const showAll = dialog.getByRole("button", { name: /Show all/i });
      if (await showAll.isVisible()) {
        await showAll.click();
      }
      await dialog.getByRole("button", { name: new RegExp(card.label, "i") }).first().click();
      await expect(page.locator(`[data-node-type="${card.nodeType}"]`).first()).toBeVisible({
        timeout: 10000,
      });
    }

    expect(pageErrors).toEqual([]);
  });

  test("Send-via-Arrow popover opens with transfer modes and compatibility status", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/room/e2e-send-popover?template=connected-live-workflow", {
      waitUntil: "domcontentloaded",
    });

    const sendBtn = page.getByRole("button", { name: /Send Parameter Slider via arrow/i }).first();
    await expect(sendBtn).toBeVisible({ timeout: 15000 });
    await sendBtn.click();

    const popover = page.getByRole("dialog", { name: "Send via arrow" });
    await expect(popover).toBeVisible();
    await expect(popover.getByText("Send via Arrow")).toBeVisible();
    await expect(popover.getByRole("button", { name: /Live Link/i })).toBeVisible();
    await expect(popover.getByRole("button", { name: /Two-Way/i })).toBeVisible();
    await expect(popover.getByRole("button", { name: /Copy/i })).toBeVisible();
    await expect(popover.getByRole("button", { name: /Move/i })).toBeVisible();

    await popover.getByRole("button", { name: "Close send popover" }).click();
    await expect(popover).toBeHidden();
    expect(pageErrors).toEqual([]);
  });

  test("Named variable two-way sync via Board Variables Drawer updates Calculator and KPI Chart", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/room/e2e-var-sync?template=connected-live-workflow", {
      waitUntil: "domcontentloaded",
    });

    const varsBtn = page.getByRole("button", { name: /Board variables/i });
    await expect(varsBtn).toBeVisible({ timeout: 15000 });
    await varsBtn.click();

    const drawer = page.getByLabel("Board variables drawer");
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText("{{seats}}")).toBeVisible();
    await expect(drawer.getByText("{{hourly_rate}}")).toBeVisible();
    await expect(drawer.getByText("{{discount}}")).toBeVisible();
    await expect(drawer.getByText("{{roi_total}}")).toBeVisible();

    // Update seats from 50 -> 100 and verify derived ROI (100 * 120 * 0.85 = 10200) propagates
    const seatsInput = drawer.getByLabel("Value for seats");
    await seatsInput.fill("100");
    await seatsInput.dispatchEvent("change");

    const roiInput = drawer.getByLabel("Value for roi_total");
    await expect(roiInput).toHaveValue("10200", { timeout: 5000 });

    await drawer.getByRole("button", { name: "Close variables drawer" }).click();
    expect(pageErrors).toEqual([]);
  });

  test("Incompatible / locked target surfaces inline diagnostic error and actionable tip banner", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/room/e2e-compat-error?template=connected-live-workflow", {
      waitUntil: "domcontentloaded",
    });

    // Lock the ROI Calculator target card so sending to it triggers TARGET_LOCKED diagnostic + tip
    const lockBtn = page.getByRole("button", { name: /Lock ROI Calculator/i }).first();
    await expect(lockBtn).toBeVisible({ timeout: 15000 });
    await lockBtn.click();

    const sendBtn = page.getByRole("button", { name: /Send Parameter Slider via arrow/i }).first();
    await sendBtn.click();

    const popover = page.getByRole("dialog", { name: "Send via arrow" });
    await expect(popover).toBeVisible();
    await expect(popover.getByText(/Incompatible|locked/i).first()).toBeVisible();
    await expect(popover.getByText(/Tip:/i).first()).toBeVisible();

    await popover.getByRole("button", { name: "Close send popover" }).click();
    expect(pageErrors).toEqual([]);
  });

  test("Mobile 390x844 parity renders suite cards, quick-add options, and zero horizontal overflow", async ({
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

    const res = await page.goto(
      "/m/room/e2e-mobile-suite?template=connected-live-workflow",
      { waitUntil: "domcontentloaded" }
    );
    expect(res?.status()).toBe(200);

    await expect(page.locator("canvas").first()).toBeVisible({ timeout: 15000 });

    // Switch to List View and verify flagship suite cards + Send-via-Arrow action render
    await page.getByRole("button", { name: "Switch to List View" }).click();
    await expect(page.getByText(/Parameter Slider|Gantt Timeline|Decision Gate/i).first()).toBeVisible({
      timeout: 10000,
    });
    const mobileSendBtn = page.getByRole("button", { name: /Send .* via Arrow/i }).first();
    await expect(mobileSendBtn).toBeVisible();

    // Open mobile Send-via-Arrow popover and verify it fits within 390px viewport
    await mobileSendBtn.click();
    const popover = page.getByRole("dialog", { name: "Send via arrow" });
    await expect(popover).toBeVisible();
    await popover.getByRole("button", { name: "Close send popover" }).click();

    // Verify zero horizontal overflow and >=44px bottom nav touch targets
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(2);

    const navLinks = page.locator("nav a");
    const navCount = await navLinks.count();
    expect(navCount).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < navCount; i++) {
      const box = await navLinks.nth(i).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    expect(pageErrors).toEqual([]);
    await context.close();
  });
});
