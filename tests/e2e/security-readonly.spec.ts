import { expect, test } from "@playwright/test";

test.describe("Security headers, read-only enforcement & CodeCellNode sandbox", () => {
  test("serves strict HTTP security headers on / without cdnjs", async ({ request }) => {
    const res = await request.get("/");
    expect(res.ok()).toBe(true);

    const headers = res.headers();
    expect(headers["content-security-policy"]).toBeTruthy();
    expect(headers["content-security-policy"]).toContain("wasm-unsafe-eval");
    expect(headers["content-security-policy"]).not.toContain("cdnjs.cloudflare.com");
    expect(headers["x-frame-options"]?.toUpperCase()).toBe("DENY");
    expect(headers["x-content-type-options"]?.toLowerCase()).toBe("nosniff");
  });

  test("rejects ?mode=view bypass on WebSocket upgrade without a valid ticket", async ({ page }) => {
    const roomId = `e2e-readonly-${Date.now()}`;
    await page.goto("/");

    const syncHttpUrl = process.env.NEXT_PUBLIC_SYNC_SERVER_URL ?? "http://localhost:4444";
    const syncWsUrl = syncHttpUrl.replace(/^http/, "ws");

    // Attempt direct WS upgrade with ?mode=view and no ticket
    const rejected = await page.evaluate(async (url) => {
      return new Promise<boolean>((resolve) => {
        const ws = new WebSocket(url);
        const timer = setTimeout(() => {
          ws.close();
          resolve(false);
        }, 4_000);
        ws.onopen = () => {
          clearTimeout(timer);
          ws.close();
          resolve(false);
        };
        ws.onerror = () => {
          clearTimeout(timer);
          resolve(true);
        };
        ws.onclose = (ev) => {
          clearTimeout(timer);
          resolve(ev.code !== 1000);
        };
      });
    }, `${syncWsUrl}/rooms/${roomId}?mode=view`);

    expect(rejected).toBe(true);
  });

  test("keeps CodeCellNode sandboxed with no Run button by default and no allow-same-origin", async ({
    page,
  }) => {
    const roomId = `e2e-code-sandbox-${Date.now()}`;
    await page.goto(`/room/${roomId}`);

    await page.getByRole("button", { name: "Add a card" }).click();
    const dialog = page.getByRole("dialog", { name: "Add a card" });
    await expect(dialog).toBeVisible();
    const showAll = dialog.getByRole("button", { name: /Show all/i });
    if (await showAll.isVisible()) {
      await showAll.click();
    }
    const codeTool = dialog.locator('[data-tool="code"]');
    await codeTool.click();

    const codeNode = page.locator('[data-node-type="code"]').first();
    await expect(codeNode).toBeVisible({ timeout: 10_000 });

    // Default allowCodeExecution=false hides execution button
    await expect(codeNode.getByRole("button", { name: /^run$/i })).toHaveCount(0);

    // If any iframe is present inside the code cell, it must never grant allow-same-origin
    const iframes = codeNode.locator("iframe");
    const count = await iframes.count();
    for (let i = 0; i < count; i++) {
      const sandbox = await iframes.nth(i).getAttribute("sandbox");
      expect(sandbox ?? "").not.toContain("allow-same-origin");
    }
  });
});
