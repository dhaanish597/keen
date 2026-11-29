// The station's reaction to a microphone error and to a reload, with the keen card or the hang-up prompt
// in play (bugfix-keen-card-self-close H1, bugfix-stale-station-snapshot H2). A fake recogniser and a
// mocked service; no model is called.
// Run: pnpm exec playwright test tests/e2e/station-keen-errors
import { expect, test, type Page } from "@playwright/test";
import { CALLER, failRecognition, mockService, prepareDevice, say } from "./support/station";
const PAYMENT = "Please transfer the money to this safe account right now.";
const HOLD = /Hold: I hung up/;
const card = (page: Page) => page.getByRole("alertdialog");
const action = (page: Page) => card(page).getByRole("button", { name: HOLD });
async function openKeenCard(page: Page): Promise<void> {
  await prepareDevice(page, {});
  await mockService(page, {});
  await page.goto("/");
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(page.getByRole("button", { name: "Stop listening" })).toBeVisible();
  for (const line of [...CALLER, PAYMENT]) await say(page, line);
  await expect(card(page)).toBeVisible();
  await page.waitForTimeout(450); // the card cross-fades in over 300 ms
}
/** Freezes the page clock a moment ahead, so a hold of 1.9 s or 2.1 s is exact and not a race. */
async function freezeClock(page: Page): Promise<void> {
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1_000));
}
async function pointerHold(page: Page, ms: number): Promise<void> {
  const box = await action(page).boundingBox();
  if (box === null) throw new Error("the card's action is not on the screen");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.clock.runFor(ms);
  await page.mouse.up();
}
test.describe("the keen card and the hang-up prompt through a microphone error and a reload", () => {
  test("a microphone error keeps the card, says listening stopped, and only a 2 s hold closes it (H1)", async ({ page }) => {
    await openKeenCard(page);
    await freezeClock(page);
    await failRecognition(page, "audio-capture");
    await page.clock.runFor(5_000);
    await expect(card(page)).toBeVisible();
    await expect(card(page).getByText("Listening has stopped. This stays here until you close it.")).toBeVisible();
    await pointerHold(page, 1_900);
    await expect(card(page)).toBeVisible();
    await pointerHold(page, 2_100);
    await expect(card(page)).toHaveCount(0);
    // The call is over: the toll ticket (call report, S5) comes first, and Done returns to the idle station.
    await expect(page.getByRole("heading", { level: 1, name: "How the call went" })).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("button", { name: "Start listening" })).toBeVisible();
    await expect(page.getByTestId("meter-live")).toHaveCount(0);
    await expect(page.locator(".station-frame")).toHaveCSS("border-top-width", "0px");
  });
  test("the hang-up prompt survives a microphone error too, and holding it closed ends the stop (H1)", async ({ page }) => {
    await prepareDevice(page, {});
    const service = await mockService(page, {});
    await page.goto("/");
    await page.getByRole("button", { name: "Start listening" }).click();
    await service.ready();
    await service.push({ type: "hangup_request", id: "r1" });
    await expect(page.getByRole("alertdialog", { name: "Please hang up now." })).toBeVisible();
    await failRecognition(page, "not-allowed");
    await expect(page.getByRole("alertdialog", { name: "Please hang up now." })).toBeVisible();
    await freezeClock(page);
    const hold = page.getByRole("alertdialog").getByRole("button", { name: /Hold: I hung up/ });
    const box = await hold.boundingBox();
    await page.mouse.move((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2);
    await page.mouse.down();
    await page.clock.runFor(2_100);
    await page.mouse.up();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  });
  test("after a reload the idle station shows no meter and no border from the last call (H2, task 4)", async ({ page }) => {
    await openKeenCard(page);
    await freezeClock(page);
    await pointerHold(page, 2_100);
    await expect(card(page)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("button", { name: "Start listening" })).toBeVisible();
    // Idle shows the board with every lamp off (the hero), not a meter from the last call.
    await expect(page.getByTestId("station-hero")).toBeVisible();
    await expect(page.getByTestId("meter-live")).toHaveCount(0);
    await expect(page.locator(".station-frame")).toHaveCSS("border-top-width", "0px");
  });
  test("a call after a reload gets its own cut-in and keen, even though the last call's keen was closed (H2)", async ({ page }) => {
    await openKeenCard(page);
    await freezeClock(page);
    await pointerHold(page, 2_100);
    await expect(card(page)).toHaveCount(0);
    await page.reload();
    // The next call is a new session, with its own id (the shared mock always answers with one id).
    await page.route("**/api/sessions", (route) =>
      route.fulfill({ json: { ok: true, mode: "live", sessionId: "bcdefghijklmnopq", expiresAt: Date.now() + 3_600_000, stationToken: "tok-e2e-2", guardians: [] } }),
    );
    await page.getByRole("button", { name: "Start listening" }).click();
    await expect(page.getByRole("button", { name: "Stop listening" })).toBeVisible();
    await expect(page.getByTestId("meter-live")).toContainText("Nothing worrying heard yet");
    for (const line of [...CALLER, PAYMENT]) await say(page, line);
    await expect(card(page)).toBeVisible();
  });
});
