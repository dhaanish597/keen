// The demo guardian in a second tab (guardian-switchboard T8.1). The station is the real station
// page with a fake recogniser, the room is the real local Worker (wrangler dev), and the guardian is
// the demo link opened in a second page of the same browser context, on a 360 px phone. The test
// answers /api/analyze with a lexicon-only reply, so no model is called. Run:
//   pnpm exec playwright test tests/e2e/guardian-demo
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { holdButton, listenOnDemoRoom, openGuardianTab } from "./support/guardian";
import { CALLER, say } from "./support/station";
import { ensureWorker, stopWorker } from "./support/worker";
test.beforeAll(async () => { await ensureWorker(); });
test.afterAll(() => { stopWorker(); });
async function axeIssues(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}
const meter = (page: Page) => page.getByTestId("meter-live");
const note = (page: Page) => page.getByTestId("family-note");
test.describe("demo guardian in a second tab", () => {
  test("joins, gets the taar, confirms it, and only then does the station say the family was alerted; Hang up now reaches the station; the end reaches both", async ({ page, context }) => {
    const station = await listenOnDemoRoom(page);
    const { page: guardian, gate } = await openGuardianTab(context, await station.guardianUrl());
    await expect(guardian.getByRole("heading", { level: 1, name: "Demo's call" })).toBeVisible();
    await expect(guardian.getByText("Practice call: this is a Replay, not a real call.")).toBeVisible();
    await expect(note(page).getByText("Your family has joined.")).toBeVisible();
    await expect(note(page).getByText(/alerted/)).toHaveCount(0);

    gate.hold(); // the guardian's acknowledgement stays on its page until the test lets it go
    for (const line of CALLER.slice(0, 3)) await say(page, line);
    await expect(meter(page)).toContainText("Step 3 of 5");
    await expect(guardian.getByText(CALLER[0])).toBeVisible();
    await expect(guardian.getByRole("alert")).toContainText("Stage 3");
    await expect(guardian.getByRole("alert")).toContainText("Told to keep it secret");
    await expect(guardian.getByText("Stage 3 of 5: Told to keep it secret", { exact: true }).first()).toBeAttached();
    expect(await axeIssues(guardian), "guardian with the taar").toEqual([]);

    // The taar reached the guardian and she has seen it, but the Worker has not heard so yet.
    await expect.poll(gate.held).toBe(1);
    await expect(note(page).getByText(/alerted/)).toHaveCount(0);
    gate.release();
    await expect(note(page).getByText("This is Keen, the operator. Your family has been alerted.")).toBeVisible();
    await expect(note(page).getByText("Your family has been alerted.", { exact: true })).toBeVisible();

    await guardian.getByRole("button", { name: "Hang up now" }).click();
    const prompt = page.getByRole("alertdialog", { name: "Please hang up now." });
    await expect(prompt).toBeVisible();
    await expect(page.getByText("Your family asked.")).toBeVisible();
    await expect(guardian.locator("p", { hasText: "Keen showed Demo your message." })).toBeVisible();
    expect(await axeIssues(page), "station with the hang-up prompt").toEqual([]);
    await holdButton(page, /Hold: I hung up/, 1_200);
    await expect(prompt).toBeVisible(); // a short hold does not dismiss it
    await holdButton(page, /Hold: I hung up/, 2_400);
    await expect(prompt).toHaveCount(0);

    await page.getByRole("button", { name: "Stop listening" }).click();
    await expect(guardian.getByRole("heading", { level: 1, name: "This call has ended" })).toBeVisible();
    await expect(guardian.getByText("Keen has deleted what it heard on this call.")).toBeVisible();
    await expect(guardian.getByText(CALLER[0])).toHaveCount(0);
  });
  test("a spoken number reaches the guardian redacted, through the real room", async ({ page, context }) => {
    const station = await listenOnDemoRoom(page);
    const { page: guardian } = await openGuardianTab(context, await station.guardianUrl());
    await expect(guardian.getByRole("heading", { level: 1, name: "Demo's call" })).toBeVisible();
    await say(page, "My account number is 9 8 7 6 5 4 3 2 1 0 please note it.");
    await expect(guardian.getByText(/My account number is hidden/)).toBeVisible();
    // The transcript text only: the page also shows stage numbers, a risk number and the row times.
    expect((await guardian.locator("[data-line-text]").allInnerTexts()).join("\n")).not.toMatch(/\d(\D{0,2}\d){5}/);
  });
});
