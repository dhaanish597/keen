// End-to-end tests for the web app.
//  - `chromium` runs the station and séance specs against the Vite dev server, with /api answered by
//    the test (page.route) and every socket by page.routeWebSocket: no model call, no network.
//  - `android-touch` runs tests/e2e/touch.spec.ts as a touch-emulated Android phone (360 x 780, 3x, CDP touch events).
//  - `a11y-phone`, `a11y-desktop` and `webkit` run tests/e2e/a11y.spec.ts against the built app served
//    by `wrangler dev` (scripts/e2e-server.mjs): the real _headers and CSP, the real Worker, no secret.
// Run all: pnpm test:e2e      One spec: pnpm exec playwright test tests/e2e/a11y
import { defineConfig, devices } from "@playwright/test";
const PORT = Number(process.env.E2E_PORT ?? 5199);
const WORKER_URL = "http://localhost:8787";
const a11y = { testMatch: "**/a11y.spec.ts" } as const;
const touch = { testMatch: "**/touch.spec.ts" } as const;
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    ...devices["Desktop Chrome"],
    // The station must work one-handed on a 360 px wide phone.
    viewport: { width: 360, height: 780 },
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", testIgnore: [a11y.testMatch, touch.testMatch] },
    // The service worker would answer some requests before page.route sees them.
    { name: "a11y-phone", ...a11y, use: { baseURL: WORKER_URL, viewport: { width: 360, height: 740 }, serviceWorkers: "block" } },
    { name: "a11y-desktop", ...a11y, use: { baseURL: WORKER_URL, viewport: { width: 1280, height: 800 }, serviceWorkers: "block" } },
    // An Android phone: 360 x 780 CSS px at 3x, real touch input (isMobile, hasTouch), Indian English. Built app on the local Worker.
    {
      name: "android-touch",
      ...touch,
      use: {
        ...devices["Pixel 5"],
        viewport: { width: 360, height: 780 },
        screen: { width: 360, height: 780 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        locale: "en-IN",
        baseURL: WORKER_URL,
        serviceWorkers: "block",
      },
    },
    { name: "webkit", ...a11y, grep: /@webkit/, use: { ...devices["Desktop Safari"], baseURL: WORKER_URL, viewport: { width: 1280, height: 800 }, serviceWorkers: "block" } },
  ],
  webServer: [
    {
      command: `pnpm --filter @keen/web exec vite --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: "node scripts/e2e-server.mjs",
      url: `${WORKER_URL}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
    },
  ],
});
