// /lab end to end (ops-hardening T8.2, R11): the panel on a 360 px phone with axe in night and calm
// mode. Most tests answer /api/lab from the test (page.route), so the numbers are known; the last one
// reads the real local Worker. No model is called anywhere. Run: pnpm exec playwright test tests/e2e/lab
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ensureWorker, stopWorker } from "./support/worker";
const zero = { ok: 0, timeout: 0, rate_limited: 0, schema_error: 0, http_error: 0 };
const idle = { calls: 0, ok: 0, retries: 0, outcomes: zero, p50Ms: null, p95Ms: null };
const groq = { calls: 40, ok: 30, retries: 2, outcomes: { ...zero, ok: 30, timeout: 8, rate_limited: 2 }, p50Ms: 320, p95Ms: 1_900 };
const lexicon = { calls: 10, ok: 10, retries: 0, outcomes: { ...zero, ok: 10 }, p50Ms: 1, p95Ms: 3 };
const BUSY = { ok: true, windowHours: 24, providers: { groq, workers_ai: idle, lexicon }, degradedResponses: 10, totalResponses: 40 };
const EMPTY = { ok: true, windowHours: 24, providers: { groq: idle, workers_ai: idle, lexicon: idle }, degradedResponses: 0, totalResponses: 0 };
const settings = (calm: boolean, lang = "en"): string => JSON.stringify({ consent: null, lang, forParent: false, calm, sound: "off" });
const viewer = (calm: boolean, lang = "en"): string => JSON.stringify({ lang, calm, sound: "off" });
/** /lab is a viewer page (calm-accessibility scopes): `keen.viewer` is its scope, `keen.settings` is what it read before. */
const seed = ([a, b]: readonly [string, string]): void => {
  if (window.localStorage.getItem("keen.settings") === null) window.localStorage.setItem("keen.settings", a);
  if (window.localStorage.getItem("keen.viewer") === null) window.localStorage.setItem("keen.viewer", b);
};
async function open(page: Page, answers: readonly { status: number; body: unknown }[], calm = false, lang = "en"): Promise<() => number> {
  let calls = 0;
  await page.addInitScript(seed, [settings(calm, lang), viewer(calm, lang)] as const);
  await page.route("**/api/lab", (route) => {
    const answer = answers[Math.min(calls, answers.length - 1)] ?? { status: 500, body: { ok: false, error: "x" } };
    calls += 1;
    return route.fulfill({ status: answer.status, json: answer.body });
  });
  await page.goto("/lab");
  return () => calls;
}
async function axeIssues(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}
/** Enamel Exchange keeps the numbers as tiles and bars; the table sits in a "See the table" disclosure (ui-design rule 3). */
async function showTable(page: Page): Promise<void> {
  const summary = page.getByText("See the table", { exact: true });
  await summary.click();
  await expect(page.getByRole("table")).toBeVisible();
}
const noBrokenNumbers = async (page: Page): Promise<void> => {
  expect(await page.locator("body").innerText()).not.toMatch(/NaN|undefined|null|Infinity/);
};
for (const calm of [false, true]) {
  test.describe(`/lab on a 360 px phone, ${calm ? "calm" : "night"} mode`, () => {
    test("shows the table with its caption and scopes, loads once, and is axe clean", async ({ page }) => {
      const calls = await open(page, [{ status: 200, body: BUSY }], calm);
      await showTable(page);
      const table = page.getByRole("table", { name: "Calls to each helper in the last 24 hours" });
      await expect(table).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-mode", calm ? "day" : "night");
      await expect(table.getByRole("rowheader")).toHaveText(["Groq", "Workers AI", "Word list, no model"]);
      await expect(table.locator("th[scope=col]")).toHaveCount(7);
      await expect(table.locator("th[scope=row]")).toHaveCount(3);
      await expect(page.getByText("25%")).toBeVisible(); // 10 of 40 answers had less help
      await expect(table.getByRole("row", { name: /^Workers AI/ })).toContainText("–");
      await noBrokenNumbers(page);
      expect(await axeIssues(page), "table").toEqual([]);
      expect(calls()).toBe(1);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
    test("calm messages for 429, failure and an empty window are axe clean, and Refresh recovers", async ({ page }) => {
      const calls = await open(page, [{ status: 429, body: { ok: false, error: "x" } }, { status: 503, body: { ok: false, error: "x" } }, { status: 200, body: EMPTY }, { status: 200, body: BUSY }], calm);
      await expect(page.getByRole("alert")).toHaveText("This page has been opened a lot for now. Please try again in a while.");
      expect(await axeIssues(page), "429").toEqual([]);
      await page.getByRole("button", { name: "Refresh" }).click();
      await expect(page.getByRole("alert")).toHaveText("The numbers could not be loaded. Please try again.");
      expect(await axeIssues(page), "failure").toEqual([]);
      await page.getByRole("button", { name: "Refresh" }).click();
      await expect(page.locator("main").getByText("Nothing has been asked of the helpers in the last 24 hours.")).toBeVisible();
      await expect(page.getByRole("table")).toHaveCount(0);
      expect(await axeIssues(page), "empty").toEqual([]);
      await page.getByRole("button", { name: "Refresh" }).click();
      await showTable(page);
      expect(calls()).toBe(4);
    });
  });
}
test("never polls: a quiet minute makes no second request, and Refresh is one request", async ({ page }) => {
  const calls = await open(page, [{ status: 200, body: BUSY }]);
  await showTable(page);
  await page.waitForTimeout(1_500);
  expect(calls()).toBe(1);
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect.poll(calls).toBe(2);
});
test("opens with no consent screen and no setup, and its Refresh button is at least 56 px tall", async ({ page }) => {
  await open(page, [{ status: 200, body: BUSY }]);
  await expect(page.getByRole("heading", { level: 1, name: "How Keen's helpers did in the last 24 hours" })).toBeVisible();
  await expect(page.getByText(/Before Keen listens/)).toHaveCount(0);
  const box = await page.getByRole("button", { name: "Refresh" }).boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(56);
});
test("in Hindi and Tamil the page shows no raw key and no broken number", async ({ page, browser }) => {
  for (const lang of ["hi", "ta"]) {
    const fresh = await browser.newContext({ viewport: { width: 360, height: 780 } });
    const p = await fresh.newPage();
    await open(p, [{ status: 200, body: BUSY }], false, lang);
    await expect(p.locator("html")).toHaveAttribute("lang", lang);
    await expect(p.locator("main details").first().locator("summary")).toBeVisible();
    await p.locator("main details").first().locator("summary").click();
    await expect(p.getByRole("table")).toBeVisible();
    expect(await p.locator("body").innerText()).not.toMatch(/\blab\.[a-z_.]+\b/);
    await noBrokenNumbers(p);
    await fresh.close();
  }
  await page.close();
});
test.describe("against the real local Worker", () => {
  test.beforeAll(async () => { await ensureWorker(); });
  test.afterAll(() => { stopWorker(); });
  test("shows what the Worker really has: a table or the empty message, never a broken number", async ({ page }) => {
    await page.addInitScript(seed, [settings(false), viewer(false)] as const);
    const answer = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/lab");
    await page.goto("/lab");
    expect((await answer).status()).toBe(200);
    await expect(page.getByText("See the table", { exact: true }).or(page.locator("main").getByText("Nothing has been asked of the helpers in the last 24 hours."))).toBeVisible();
    await noBrokenNumbers(page);
    expect(await axeIssues(page), "real data").toEqual([]);
  });
});
