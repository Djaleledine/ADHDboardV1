import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 45_000,
  retries: process.env.CI ? 1 : 0,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      command: "pnpm --filter @velocanvas/sync-server start",
      url: "http://localhost:4444/health",
      reuseExistingServer: true,
      timeout: 30_000,
      env: {
        PORT: "4444",
        ALLOWED_ORIGINS: "http://localhost:3000",
        ALLOW_ANONYMOUS_ROOMS: "true",
        ALLOW_EMPTY_ORIGIN: "true",
        TICKET_SECRET: "e2e-ticket-secret-32bytes-minimum!",
      },
    },
    {
      command: "pnpm --filter @velocanvas/web start",
      url: "http://localhost:3000",
      reuseExistingServer: true,
      timeout: 60_000,
      env: {
        PORT: "3000",
        NEXT_PUBLIC_SYNC_SERVER_URL: "http://localhost:4444",
      },
    },
  ],
});
