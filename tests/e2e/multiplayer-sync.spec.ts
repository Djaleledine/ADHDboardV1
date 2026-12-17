import { expect, test } from "@playwright/test";

test("two browser tabs converge with zero conflict after offline edits", async ({ browser }) => {
  const roomId = `e2e-sync-${Date.now()}`;

  const contextA = await browser.newContext();
  const contextB = await browser.newContext();

  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();

  await Promise.all([
    pageA.goto(`/room/${roomId}`),
    pageB.goto(`/room/${roomId}`),
  ]);

  // Wait for both clients to establish live WebSocket sync
  await expect(pageA.locator('[data-sync-status="connected"]')).toBeVisible({ timeout: 15_000 });
  await expect(pageB.locator('[data-sync-status="connected"]')).toBeVisible({ timeout: 15_000 });

  // Take Tab B completely offline
  await contextB.setOffline(true);
  await expect(pageB.locator('[data-sync-status="offline"]')).toBeVisible({ timeout: 10_000 });

  // Create a sticky note in Tab A (online)
  await pageA.locator('[data-tool="sticky"]').click();
  await pageA.mouse.click(400, 300);
  const noteA = pageA.locator('[data-node-type="sticky"] textarea').first();
  await noteA.fill("Created online in Tab A");

  // Create a sticky note in Tab B (offline)
  await pageB.locator('[data-tool="sticky"]').click();
  await pageB.mouse.click(750, 320);
  const noteB = pageB.locator('[data-node-type="sticky"] textarea').first();
  await noteB.fill("Created offline in Tab B");

  // Reconnect Tab B and verify CRDT zero-conflict convergence on both tabs
  await contextB.setOffline(false);
  await expect(pageB.locator('[data-sync-status="connected"]')).toBeVisible({ timeout: 15_000 });

  await expect(pageA.locator('[data-node-type="sticky"]')).toHaveCount(2, { timeout: 15_000 });
  await expect(pageB.locator('[data-node-type="sticky"]')).toHaveCount(2, { timeout: 15_000 });

  await contextA.close();
  await contextB.close();
});
