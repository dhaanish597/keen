// A touch-emulated Android phone (project `android-touch`: 360 x 780, 3x, isMobile, hasTouch, en-IN) against
// the built app on the local Worker. It checks what a pointer-driven run cannot: a tap is not a hold, a long
// press opens no menu and selects nothing, and nothing needs a mouse. No model is called.
// Run: pnpm exec playwright test --project=android-touch
import { expect, test, type Locator, type Page } from "@playwright/test";
import { playReplayToKeen } from "./support/replay-keen";
import { answerAnalyze, fromRandomClient, prepareReplayContext } from "./support/replay";
import { KEY_ROUTES } from "./support/routes";
import { createDemo, openStation, stationHangups, stationSend, verdict } from "./support/seance";
import { answerAnalyzeLexiconOnly, seedScopes } from "./support/server";
import { CALLER, mockService, prepareDevice, say } from "./support/station";
import { fullyInViewport, touchHold, touchSideEffects, watchTouchSideEffects } from "./support/touch";
import { overflowCulprits, overflowX } from "./support/targets";
import { CREAM, pageBackground, smallText } from "./support/visual";
const PAYMENT = "Please transfer the money to this safe account right now.";
const HOLD_MS = 2_000;
const keenCard = (page: Page) => page.getByRole("alertdialog");
const keenAction = (page: Page) => keenCard(page).getByRole("button", { name: /Hold: I hung up/ });
/**
 * A finger that lands, waits and lifts must not select text or open a menu. Headless Chrome's touch input
 * does not produce Android's long-press menu or word selection by itself (a long press on plain text in this
 * project selects nothing either), so two things are checked: what happened (`expectNothingSelected`), and
 * the guards that stop it on a real phone, while the control is still on the screen (`expectLongPressGuards`):
 * a cancelled `contextmenu`, no text selection or touch callout, and no browser gesture (`touch-action: none`).
 */
async function expectNothingSelected(page: Page): Promise<void> {
  const effects = await touchSideEffects(page);
  expect(effects.contextMenus, "every context menu the browser asked for was cancelled").toBe(effects.contextMenusCancelled);
  expect(effects.selectedText, "no text was selected").toBe("");
}
async function expectLongPressGuards(control: Locator): Promise<void> {
  const guards = await control.evaluate((el) => {
    const style = getComputedStyle(el);
    const notCancelled = el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    return { cancelled: !notCancelled, userSelect: style.userSelect, callout: style.getPropertyValue("-webkit-touch-callout"), touchAction: style.touchAction };
  });
  expect(guards).toMatchObject({ cancelled: true, userSelect: "none", touchAction: "none" });
  expect(["none", ""]).toContain(guards.callout); // an empty value means the engine has no such property
}
test.describe("consent, setup and the first listen, by touch", () => {
  test("a fresh phone: I agree, language, who it is for, a name, skip the rest, Go to Keen, Start listening", async ({ page }) => {
    await prepareDevice(page, { fresh: true });
    await mockService(page);
    await fromRandomClient(page, "**/api/stations*");
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Before Keen listens" })).toBeVisible();
    await page.getByRole("button", { name: "I agree" }).tap();
    await page.getByRole("button", { name: /English/ }).tap();
    await page.getByRole("button", { name: "Me", exact: true }).tap();
    await page.getByLabel(/A name your family will see/).fill("Amma");
    await page.getByRole("button", { name: "Next", exact: true }).tap();
    for (const step of ["Pair with family", "Record a message from your family"]) {
      await expect(page.getByRole("heading", { name: step })).toBeVisible();
      await page.getByRole("button", { name: "Skip for now" }).tap();
    }
    await page.getByRole("button", { name: "Skip for now" }).tap();
    await expect(page.getByRole("heading", { name: "Keen is ready" })).toBeVisible();
    await page.getByRole("button", { name: "Go to Keen" }).tap();
    const start = page.getByRole("button", { name: "Start listening" });
    await expect(start).toBeVisible();
    expect((await start.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(64);
    await start.tap();
    await expect(page.getByRole("button", { name: "Stop listening" })).toBeVisible();
  });
});
test.describe("the keen card's 2 s hold, by touch", () => {
  test("a tap does not close it, a press of 1.5 s does not, a press of 2 s does; no menu, no selection", async ({ page }) => {
    await prepareDevice(page, {});
    await mockService(page, {});
    await page.goto("/");
    await page.getByRole("button", { name: "Start listening" }).tap();
    await expect(page.getByRole("button", { name: "Stop listening" })).toBeVisible();
    for (const line of [...CALLER, PAYMENT]) await say(page, line);
    await expect(keenCard(page)).toBeVisible();
    await page.waitForTimeout(450); // the card cross-fades in over 300 ms
    await expect(keenAction(page)).toBeFocused();
    expect((await keenAction(page).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(64);
    await watchTouchSideEffects(page);
    const action = keenAction(page);
    await action.tap();
    await page.waitForTimeout(300);
    await expect(keenCard(page), "a tap").toBeVisible();
    await expectLongPressGuards(action);
    await touchHold(page, action, 1_500);
    await expect(keenCard(page), "a press of 1.5 s").toBeVisible();
    await touchHold(page, action, HOLD_MS + 300);
    await expect(keenCard(page), "a press of 2 s").toHaveCount(0);
    await expectNothingSelected(page);
  });
});
test.describe("the séance's Hang up now, by touch", () => {
  test("one tap on the guardian's phone asks the station to hang up", async ({ context, request }) => {
    const demo = await createDemo(request);
    const station = await context.newPage();
    await openStation(station, demo);
    const guardian = await context.newPage();
    await seedScopes(guardian, { lang: "en", calm: false });
    await guardian.goto(`${demo.path}${demo.hash}`);
    await expect(guardian.getByRole("heading", { level: 1, name: "Demo's call" })).toBeVisible();
    await stationSend(station, verdict(5, 90));
    await expect(keenCard(guardian)).toBeVisible();
    await guardian.waitForTimeout(450);
    const hangUp = keenCard(guardian).getByRole("button", { name: "Hang up now" });
    expect(await fullyInViewport(guardian, hangUp), "Hang up now is on the screen").toBe(true);
    expect((await hangUp.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(64);
    await hangUp.tap();
    await expect(keenCard(guardian).getByText("Keen showed Demo your message.")).toBeVisible();
    expect(await stationHangups(station)).toBe(1);
  });
});
test.describe("the Replay judge path, by touch", () => {
  test("pick the call, 2×, Play, and the keen card opens with the label on top", async ({ page }) => {
    test.setTimeout(120_000);
    await prepareReplayContext(page.context());
    await answerAnalyze(page);
    await fromRandomClient(page, "**/api/sessions");
    await playReplayToKeen(page, "tap");
    await expect(page.getByTestId("replay-label")).toContainText("Replay: real engine, recorded call");
    const action = keenCard(page).getByRole("button");
    expect(await fullyInViewport(page, action.first()), "the keen's action is on the screen").toBe(true);
  });
});
test.describe("Settings: Remove this station, by touch", () => {
  test("a tap and a press of 1.5 s remove nothing; a press of 2 s removes the station", async ({ page }) => {
    await seedScopes(page, { lang: "en", calm: false });
    await answerAnalyzeLexiconOnly(page);
    let deletes = 0;
    await page.route("**/api/stations/me", (route) => {
      if (route.request().method() === "DELETE") deletes += 1;
      return route.fulfill({ status: 200, json: { ok: true } });
    });
    await page.goto("/settings");
    const remove = page.getByRole("button", { name: /Hold for 2 seconds to remove this station/ });
    await remove.scrollIntoViewIfNeeded();
    await watchTouchSideEffects(page);
    await remove.tap();
    await page.waitForTimeout(300);
    await touchHold(page, remove, 1_500);
    await page.waitForTimeout(300);
    await expectLongPressGuards(remove);
    expect(deletes, "a tap and a short press").toBe(0);
    expect(await page.evaluate(() => localStorage.getItem("keen.station"))).not.toBeNull();
    await touchHold(page, remove, HOLD_MS + 300);
    await expect(page.locator("main").getByText("The station was removed and this device was cleared.")).toBeVisible();
    expect(deletes).toBe(1);
    expect(await page.evaluate(() => localStorage.getItem("keen.station"))).toBeNull();
    await expectNothingSelected(page);
  });
});
test.describe("no sideways scroll at 360 px on every route", () => {
  for (const route of KEY_ROUTES) {
    for (const calm of [false, true]) {
      test(`${route.name} · ${calm ? "calm" : "night"}`, async ({ page, request }) => {
        expect(page.viewportSize()?.width).toBe(360);
        await seedScopes(page, { lang: "en", calm });
        await route.open(page, request);
        await page.waitForTimeout(450);
        expect(await overflowX(page), (await overflowCulprits(page)).join("; ")).toBe(0);
        expect.soft(await pageBackground(page), "the page is cream").toBe(CREAM);
        expect.soft(await smallText(page), "text below 18 px (16 px Mono)").toEqual([]);
      });
    }
  }
});
test.describe("the visual check itself", () => {
  test("reports small text and a dark page, and ignores screen-reader-only and hidden text", async ({ page }) => {
    await page.setContent(`<body style="background:#111;font-size:20px">
      <p id="a" style="font-size:14px">too small</p><p id="b" style="font-size:15px;font-family:'Atkinson Hyperlegible Mono',monospace">mono small</p>
      <p style="font-size:16px;font-family:ui-monospace,monospace">mono fine</p><p style="font-size:18px">fine</p>
      <p class="sr-only" style="font-size:8px">read aloud only</p><p hidden style="font-size:8px">hidden</p></body>`);
    const found = (await smallText(page)).map((entry) => entry.what);
    expect(found).toHaveLength(2);
    expect(found[0]).toContain("too small");
    expect(found[1]).toContain("mono small");
    expect(await pageBackground(page)).not.toBe(CREAM);
  });
});
