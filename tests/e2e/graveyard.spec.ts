// The Graveyard end to end (replay-graveyard 7.4): a Replay to stage 5, bury the script, approve it
// through the real route with the owner token, and see the card on /graveyard. The Worker and its local
// D1 are real; the model is not called. The owner token is read from the environment
// (E2E_GRAVEYARD_ADMIN_TOKEN) or from apps/worker/.dev.vars and is never printed.
// Run: pnpm exec playwright test tests/e2e/graveyard
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { holdButton } from "./support/guardian";
import { adminToken, answerAnalyze, fromRandomClient, prepareReplayContext } from "./support/replay";
import { ensureWorker, stopWorker } from "./support/worker";

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => { await ensureWorker(); });
test.afterAll(() => { stopWorker(); });

async function axeIssues(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}

/** Plays the default call to its keen without a family view, closes the card, and ends the replay. */
async function replayToTheEnd(page: Page): Promise<void> {
  await prepareReplayContext(page.context());
  await answerAnalyze(page);
  await fromRandomClient(page, "**/api/sessions");
  await fromRandomClient(page, "**/api/graveyard");
  await page.goto("/replay");
  await page.locator('[data-script="demo-digital_arrest-en-01"]').click();
  await page.getByRole("button", { name: "2×" }).click();
  await page.getByRole("button", { name: "Play without family view" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible({ timeout: 90_000 });
  await holdButton(page, /Hold: I hung up/, 2_400);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await page.getByRole("button", { name: "End" }).click();
  await expect(page.locator("p", { hasText: "The replay has ended." })).toBeVisible();
}

test("bury a Replay, approve it as the owner, and see its card on /graveyard", async ({ page, request }) => {
  test.setTimeout(150_000);
  const token = adminToken();
  test.skip(token === null, "the owner token is not set (E2E_GRAVEYARD_ADMIN_TOKEN or apps/worker/.dev.vars)");
  await replayToTheEnd(page);

  const offer = page.getByTestId("bury-offer");
  await expect(offer.getByRole("heading", { name: "Bury this script" })).toBeVisible();
  await expect(offer.getByText("Only this card is sent. No words from the call.")).toBeVisible();
  await expect(offer.getByText("Asking for money or codes").first()).toBeVisible();
  expect(await axeIssues(page), "bury offer").toEqual([]);

  const posted = page.waitForResponse((r) => r.url().endsWith("/api/graveyard") && r.request().method() === "POST");
  await offer.getByRole("button", { name: "Send" }).click();
  const response = await posted;
  expect(response.status()).toBe(201);
  const body = JSON.parse(response.request().postData() ?? "{}") as Record<string, unknown>;
  expect(Object.keys(body).toSorted()).toEqual(["day", "explanation", "family", "lang", "maxStage", "source", "trail"]);
  expect(body).toMatchObject({ source: "replay", lang: "en", maxStage: 5 });
  const { id } = (await response.json()) as { id: string };
  // The visible note, not the Announcer's copy of it (the offer has no live region of its own).
  await expect(offer.getByText("Sent for review.")).toBeVisible();

  const auth = { authorization: `Bearer ${token}` };
  try {
    // Pending until the owner approves: the public page does not show it.
    await page.goto("/graveyard");
    await expect(page.getByRole("heading", { level: 1, name: "Scripts Keen has caught" })).toBeVisible();
    await expect(page.getByText("From a Replay")).toHaveCount(0);
    const approved = await request.post(`/api/graveyard/${id}/approve`, { headers: auth });
    expect(approved.status()).toBe(200);

    await page.goto("/graveyard");
    const card = page.locator("article", { hasText: "From a Replay" }).first();
    await expect(card).toBeVisible();
    await expect(card.getByText("Furthest it went: Asking for money or codes")).toBeVisible();
    await expect(card.locator("time")).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
    expect(await card.textContent()).not.toMatch(/Cyber Crime|aadhaar|parcel|safe account/i);
    expect(await axeIssues(page), "/graveyard with a card").toEqual([]);
  } finally {
    await request.post(`/api/graveyard/${id}/reject`, { headers: auth });
  }
});

test("a wrong or missing owner token approves nothing", async ({ request }) => {
  for (const headers of [{}, { authorization: "Bearer not-the-token" }]) {
    const response = await request.post("/api/graveyard/AbCdEfGhIjKl/approve", { headers });
    expect([401, 503]).toContain(response.status());
  }
});

test("the empty graveyard is calm and accessible at 360 px", async ({ page }) => {
  await page.route("**/api/graveyard", (route) => route.fulfill({ json: { ok: true, tombstones: [], nextCursor: null } }));
  await page.goto("/graveyard");
  // The visible text in the page, not the Announcer's copy of it, which stays for a second.
  await expect(page.locator("#main").getByText("No scripts have been added yet.")).toBeVisible();
  expect(await axeIssues(page), "/graveyard empty").toEqual([]);
});
