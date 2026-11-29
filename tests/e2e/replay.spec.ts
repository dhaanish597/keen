// The judge path end to end (replay-graveyard 4.4): /replay, the default call at 2x, the family view in a
// second tab, the real cut-in, taar and keen on both tabs, Hang up now. Run: pnpm exec playwright test tests/e2e/replay
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { holdButton } from "./support/guardian";
import { mockService, prepareDevice } from "./support/station";
import { answerAnalyze, fromRandomClient, prepareReplayContext } from "./support/replay";
import { ensureWorker, stopWorker } from "./support/worker";

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => { await ensureWorker(); });
test.afterAll(() => { stopWorker(); });

const LABEL = "Replay: real engine, recorded call";
const DEFAULT = '[data-script="demo-digital_arrest-en-01"]';
const BENIGN = '[data-script="demo-benign-bank_callback-en-01"]';

async function axeIssues(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}
const turns = (page: Page): Promise<number> => page.locator("[data-speaker]").count();
const labelVisible = (page: Page) => expect(page.getByTestId("replay-label")).toContainText(LABEL);

async function open(page: Page): Promise<void> {
  await prepareReplayContext(page.context());
  await answerAnalyze(page);
  await fromRandomClient(page, "**/api/sessions");
  await page.goto("/replay");
}

test.describe("Replay on a 360 px phone", () => {
  test("the picker lists the calls with the default first, says where the text goes, and is accessible", async ({ page }) => {
    await open(page);
    await labelVisible(page);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("[data-script]").first()).toHaveAttribute("data-script", "demo-digital_arrest-en-01");
    // The notice sits behind a disclosure (ui-design rule 2: longer text goes behind "More"); it must still be one tap away.
    await page.locator("details > summary").first().click();
    await expect(page.getByText(/Groq or Workers AI/).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /I agree|Start listening/ })).toHaveCount(0);
    expect(await axeIssues(page), "picker").toEqual([]);
  });

  test("judge path: family view in a second tab, cut-in, taar, Hang up now, the keen on both tabs, in under 120 s", async ({ page, context }) => {
    test.setTimeout(170_000);
    const startedAt = Date.now();
    await open(page);
    await page.locator(DEFAULT).click();
    await expect(page.getByRole("button", { name: "Open the family view" })).toBeVisible();
    expect(await axeIssues(page), "family view offer").toEqual([]);
    await page.getByRole("button", { name: "2×" }).click();
    const [guardian] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: "Open the family view" }).click()]);
    await expect(guardian.getByRole("heading", { level: 1, name: "Demo's call" })).toBeVisible();
    await expect(guardian.getByText("Practice call: this is a Replay, not a real call.")).toBeVisible();
    await page.bringToFront();
    await expect(page.getByRole("button", { name: "Play", exact: true })).not.toHaveAttribute("aria-disabled", "true");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await labelVisible(page);

    // The real cut-in: spoken at stage 3, and the "family alerted" line only once a guardian was notified.
    const note = page.getByTestId("family-note");
    await expect(note.getByText("Your family has been alerted.", { exact: true })).toBeVisible({ timeout: 90_000 });
    await expect(guardian.getByRole("alert")).toContainText(/Stage [345]/);
    await labelVisible(page);

    // Hang up now pauses the timeline.
    await guardian.getByRole("button", { name: "Hang up now" }).click();
    const prompt = page.getByRole("alertdialog", { name: "Please hang up now." });
    await expect(prompt).toBeVisible();
    await labelVisible(page);
    const frozen = await turns(page);
    await page.waitForTimeout(3_500);
    expect(await turns(page)).toBe(frozen);
    await holdButton(page, /Hold: I hung up/, 2_400);
    await expect(prompt).toHaveCount(0);
    await expect(page.locator("p", { hasText: "In a real call, this is where she hangs up." })).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();

    // The keen on both tabs, with the label still on top.
    await expect(page.getByRole("alertdialog")).toBeVisible({ timeout: 90_000 });
    await expect(guardian.getByRole("alertdialog")).toBeVisible({ timeout: 30_000 });
    await labelVisible(page);
    expect(Date.now() - startedAt, "opening /replay to the keen card on both tabs").toBeLessThan(120_000);
    await page.waitForTimeout(500);
    expect(await axeIssues(page), "station keen card with the label").toEqual([]);
    await expect(page.getByTestId("engine-panel")).toBeAttached();
  });

  test("the benign bank callback stays below the cut-in and ends calmly", async ({ page }) => {
    test.setTimeout(120_000);
    await open(page);
    await page.locator(BENIGN).click();
    await expect(page.getByRole("button", { name: "Play", exact: true })).not.toHaveAttribute("aria-disabled", "true");
    await page.getByRole("button", { name: "2×" }).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.locator("p", { hasText: "The replay has ended." })).toBeVisible({ timeout: 100_000 });
    await expect(page.getByTestId("family-note")).toHaveCount(0);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.getByTestId("bury-offer")).toHaveCount(0);
    await labelVisible(page);
  });

  test("without a family view the call still plays and the page says so", async ({ page }) => {
    test.setTimeout(60_000);
    await open(page);
    await page.locator(DEFAULT).click();
    await page.getByRole("button", { name: "Play without family view" }).click();
    await expect(page.getByTestId("meter-live")).toContainText("Step 1 of 5", { timeout: 45_000 });
    await page.getByRole("button", { name: "End" }).click();
    await expect(page.locator("p", { hasText: "The replay has ended." })).toBeVisible();
  });

  test("a judge who lands on / reaches the replay from the consent screen", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "I agree" })).toBeVisible();
    expect(await axeIssues(page), "consent with the link").toEqual([]);
    await page.getByRole("link", { name: "See a replay" }).click();
    await expect(page).toHaveURL(/\/replay$/);
    await labelVisible(page);
  });

  test("the set-up station offers the same link while idle, and not during a call", async ({ page }) => {
    await prepareDevice(page);
    await mockService(page);
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Start listening" })).toBeVisible();
    await expect(page.getByRole("link", { name: "See a replay" })).toBeVisible();
    await page.getByRole("button", { name: "Start listening" }).click();
    await expect(page.getByRole("button", { name: "Stop listening" })).toBeVisible();
    await expect(page.getByRole("link", { name: "See a replay" })).toHaveCount(0);
  });
});
