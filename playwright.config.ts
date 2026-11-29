// End-to-end tests for the web app. They run against the Vite dev server, with every /api call
// answered by the test (page.route) and every socket by page.routeWebSocket: no model call, no
// Worker, no network. Other specs reuse this file. Run: pnpm exec playwright test tests/e2e/station*
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 5199);

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: "list",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    ...devices["Desktop Chrome"],
    // The station must work one-handed on a 360 px wide phone.
    viewport: { width: 360, height: 780 },
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium" }],
  webServer: {
    command: `pnpm --filter @keen/web exec vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
