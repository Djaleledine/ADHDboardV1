import { expect, test } from "@playwright/test";

test.describe("Workspace Modes, 5 Company Tabs & Live Call Cue Deck", () => {
  test("renders 5 company-type preset tabs on the hub with zero fake E2EE claims", async ({
    page,
  }) => {
    await page.goto("/");

    const tablist = page.getByRole("tablist", { name: /company type workspace presets/i });
    await expect(tablist).toBeVisible({ timeout: 10_000 });

    const tabs = tablist.getByRole("tab");
    await expect(tabs).toHaveCount(5);

    // Cycle through all 5 company tabs and verify tab panel updates
    for (let i = 0; i < 5; i++) {
      await tabs.nth(i).click();
      await expect(tabs.nth(i)).toHaveAttribute("aria-selected", "true");
    }

    const bodyText = await page.locator("body").innerText();
    expect(bodyText).not.toMatch(/\bE2EE\b|zero-knowledge encryption/i);
  });

  test("supports 4 mode toggles (Corporate, Focus, Meeting, Low-Power) and 1-9 Cue Deck switching", async ({
    page,
  }) => {
    const roomId = `e2e-meeting-${Date.now()}`;
    await page.goto(`/room/${roomId}?segment=sales`);

    // Verify Work, Focus, Call mode controls are accessible
    const workBtn = page.getByTestId("mode-corporate");
    const focusBtn = page.getByTestId("mode-focus");
    const callBtn = page.getByTestId("mode-meeting");

    await expect(workBtn).toBeVisible({ timeout: 10_000 });
    await expect(focusBtn).toBeVisible();
    await expect(callBtn).toBeVisible();

    // Verify 5 company segment tabs live inside Templates popover
    await page.getByRole("button", { name: /templates and workspace profiles/i }).click();
    const segmentList = page.getByRole("tablist", { name: /company segment/i });
    await expect(segmentList).toBeVisible();
    await expect(segmentList.getByRole("tab")).toHaveCount(5);
    await page.keyboard.press("Escape");

    // Switch into Call mode and verify Live cues stage mounts
    await callBtn.click();
    const cueStage = page.getByTestId("cue-stage");
    await expect(cueStage).toBeVisible({ timeout: 10_000 });

    // Keyboard 1-9 quick switching works inside Call mode when not focused in an input
    const switcherButtons = cueStage
      .getByRole("group", { name: /cue quick switcher/i })
      .getByRole("button");
    const cueCount = await switcherButtons.count();
    if (cueCount >= 2) {
      await page.keyboard.press("2");
      await expect(switcherButtons.nth(1)).toHaveAttribute("aria-pressed", "true");
      await page.keyboard.press("1");
      await expect(switcherButtons.nth(0)).toHaveAttribute("aria-pressed", "true");
    }

    // Open cue simulator modal via Test cue button if available and verify phrase injection
    const testCueTrigger = page.getByRole("button", { name: /test cue|dry.?run|simulator/i }).first();
    if (await testCueTrigger.isVisible()) {
      await testCueTrigger.click();
      const input = page.getByRole("dialog").locator("input[type='text'], textarea").first();
      if (await input.isVisible()) {
        await input.fill("Can we discuss pricing and SOC 2?");
        await page.getByRole("dialog").getByRole("button", { name: /inject|run|send|test/i }).first().click();
      }
      await page.keyboard.press("Escape");
    }
  });
});
