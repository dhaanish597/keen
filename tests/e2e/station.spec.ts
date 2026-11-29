// The station end to end: a fake recogniser speaks the caller's lines, the real engine and the
// real pipeline run in the browser, and the service (sessions, analyze, room socket) is mocked.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { CALLER, mockService, prepareDevice, say, type Service, type StationOptions } from "./support/station";

async function openStation(page: Page, options: StationOptions = {}): Promise<Service> {
  await prepareDevice(page, options);
  const service = await mockService(page, options);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start listening" })).toBeVisible();
  return service;
}
const start = (page: Page) => page.getByRole("button", { name: "Start listening" }).click();
const frame = (page: Page) => page.locator(".station-frame");
async function listen(page: Page, options: StationOptions = {}): Promise<Service> {
  const service = await openStation(page, options);
  await start(page);
  await expect(page.getByRole("button", { name: "Stop listening" })).toBeVisible();
  await service.ready();
  return service;
}
const said = new WeakMap<Page, number>();
/** Says the caller's next lines until the meter should read `stage` (the recogniser drops repeats). */
async function reachStage(page: Page, stage: 1 | 2 | 3 | 4): Promise<void> {
  for (const line of CALLER.slice(said.get(page) ?? 0, stage)) await say(page, line);
  said.set(page, Math.max(said.get(page) ?? 0, stage));
  await expect(page.getByTestId("meter-live")).toContainText(`Step ${stage} of 5`);
}
async function axeIssues(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}
/** Holds the pointer down on a button for `ms`, then lets go. */
async function hold(page: Page, name: RegExp, ms: number): Promise<void> {
  const box = await page.getByRole("button", { name }).boundingBox();
  if (box === null) throw new Error("the hold button is not on the screen");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}

test.describe("the station on a 360 px phone", () => {
  test("follows the call from stage 0 to 4 with plain labels, a growing border and one rite line", async ({ page }) => {
    await listen(page);
    await expect(page.getByTestId("meter-live")).toHaveText("Nothing worrying heard yet");
    await expect(frame(page)).toHaveCSS("border-top-width", "0px");
    const labels = ["Claiming to be an official", "Making accusations", "Told to keep it secret", "Pushed to act fast"];
    const rites = ["I will call back on the official number.", "I will check this with my family first.", "I don't keep secrets from my family.", "I will not decide anything on this call."];
    const borders = ["2px", "4px", "6px", "8px"];
    for (const [i, line] of CALLER.entries()) {
      await say(page, line);
      await expect(page.getByTestId("meter-live")).toContainText(`Step ${i + 1} of 5: ${labels[i]}`);
      await expect(page.getByText(rites[i] ?? "")).toBeVisible();
      await expect(frame(page)).toHaveCSS("border-top-width", borders[i] ?? "");
    }
    await expect(page.getByText(/Possession|Wail|keening/i)).toHaveCount(0);
  });

  test("at stage 4 the screen is simpler: no transcript, no settings entry, help still in reach", async ({ page }) => {
    await listen(page);
    await reachStage(page, 3);
    await expect(page.getByRole("link", { name: "Change settings" })).toBeVisible();
    await expect(page.getByLabel("Heard on the call")).toBeVisible();
    await reachStage(page, 4);
    await expect(page.getByRole("link", { name: "Change settings" })).toHaveCount(0);
    await expect(page.getByLabel("Heard on the call")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /1930/ })).toHaveAttribute("href", "tel:1930");
    await expect(page.getByRole("button", { name: "Stop listening" })).toBeVisible();
  });

  test("the cut-in shows as text, and claims nothing about the family when no one is reachable", async ({ page }) => {
    await listen(page);
    await reachStage(page, 3);
    await expect(page.getByText("This is Keen, the operator. I am listening to this call.")).toBeVisible();
    await expect(page.getByText("Your family has been alerted.")).toHaveCount(0);
  });

  test("a guardian joins, is notified, and only then does the station say the family was alerted", async ({ page }) => {
    const service = await listen(page, { telegram: true });
    await reachStage(page, 3);
    // Within the 3 s wait: nothing is claimed yet.
    await expect(page.getByTestId("family-note")).toHaveCount(0);
    await service.push({ type: "presence", gid: "bbbbbbbbbbbb", channel: "seance", state: "joined" });
    await expect(page.getByTestId("family-note").getByText("Your family has joined.")).toBeVisible();
    await service.push({ type: "guardian_notified", alertId: "a1", via: "seance", at: Date.now() });
    const note = page.getByTestId("family-note");
    await expect(note.getByText("This is Keen, the operator. Your family has been alerted.")).toBeVisible();
    expect(service.sent().some((m) => m.type === "alert" && m.event === "taar")).toBe(true);
  });

  test("with a paired guardian who never answers, the station waits 3 s, then speaks the plain line", async ({ page }) => {
    await listen(page, { telegram: true });
    await reachStage(page, 3);
    await expect(page.getByText("This is Keen, the operator. I am listening to this call.")).toBeVisible({ timeout: 8_000 });
    await expect(page.getByText("Your family has been alerted.")).toHaveCount(0);
  });

  test("a Hang up now request opens one prompt, is acknowledged, and closes only after a 2 s hold", async ({ page }) => {
    const service = await listen(page);
    await reachStage(page, 3);
    await service.push({ type: "hangup_request", id: "r1" });
    const dialog = page.getByRole("alertdialog", { name: "Please hang up now." });
    await expect(dialog).toBeVisible();
    await expect(page.getByText("Your family asked.")).toBeVisible();
    await service.push({ type: "hangup_request", id: "r2" });
    await expect(page.getByRole("alertdialog")).toHaveCount(1);
    await expect.poll(() => service.sent().filter((m) => m.type === "ack").map((m) => m.ref)).toEqual(["r1", "r2"]);
    await page.keyboard.press("Escape");
    await hold(page, /Hold: I hung up/, 1_200);
    await expect(dialog).toBeVisible();
    await hold(page, /Hold: I hung up/, 2_400);
    await expect(dialog).toHaveCount(0);
  });

  test("shows the degraded badge on a lexicon-only answer and clears it on a good one", async ({ page }) => {
    await listen(page, { analyze: "degraded" });
    await say(page, CALLER[0]);
    await expect(page.getByText(/Less help right now/)).toBeVisible();
    await page.unroute("**/api/analyze");
    await page.route("**/api/analyze", (route) =>
      route.fulfill({ json: { ok: true, signals: [], provider: "groq", model: "mock", latencyMs: 3, degraded: false } }),
    );
    await say(page, CALLER[1]);
    await expect(page.getByText(/Less help right now/)).toHaveCount(0, { timeout: 15_000 });
  });

  test("no number leaves the station: a spoken number reaches the room redacted", async ({ page }) => {
    const service = await listen(page);
    await say(page, "My account number is 9 8 7 6 5 4 3 2 1 0 please note it.");
    await expect.poll(() => service.sent().filter((m) => m.type === "utterance").length).toBeGreaterThan(0);
    const texts = service.sent().flatMap((m) => (m.type === "utterance" ? [String(m.text)] : []));
    expect(texts.join(" ")).not.toMatch(/\d(\D{0,2}\d){5}/);
    expect(texts.join(" ")).toContain("[NUM]");
  });
});

for (const calm of [false, true]) {
  test.describe(`axe, ${calm ? "calm" : "night"} mode`, () => {
    test("is clean at stages 0, 3 and 4", async ({ page }) => {
      await listen(page, { calm });
      expect(await axeIssues(page), "stage 0").toEqual([]);
      await reachStage(page, 3);
      expect(await axeIssues(page), "stage 3").toEqual([]);
      await reachStage(page, 4);
      expect(await axeIssues(page), "stage 4").toEqual([]);
    });
    test("is clean while idle and with a hang-up prompt open", async ({ page }) => {
      const service = await openStation(page, { calm });
      expect(await axeIssues(page), "idle").toEqual([]);
      await start(page);
      await service.push({ type: "hangup_request", id: "r1" });
      await expect(page.getByRole("alertdialog")).toBeVisible();
      expect(await axeIssues(page), "hang-up prompt").toEqual([]);
    });
  });
}

test("the page works with no horizontal scroll at 360 px", async ({ page }) => {
  await listen(page);
  await reachStage(page, 4);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
