// The accessibility sweep (calm-accessibility 5.2): every key route at 360 x 740 and 1280 x 800, in night
// and day mode, against the built app on a local Worker. The projects set the viewport (playwright.config.ts).
import { expect, test, type Page } from "@playwright/test";
import { axeIssues, axeStructureIssues } from "./support/axe";
import { pairProblems, shownPairs } from "./support/colours";
import { watchCsp } from "./support/csp";
import { focusHiddenBySticky, holdKey, tabTo } from "./support/keyboard";
import { describeRegions, politeRegions, watchPoliteRegions } from "./support/live-region";
import { unmarkedEnglish } from "./support/language";
import { answerAnalyze, fromRandomClient, prepareReplayContext } from "./support/replay";
import { playReplayToKeen } from "./support/replay-keen";
import { KEY_ROUTES } from "./support/routes";
import { createDemo, openGuardian, openStation, stationSend, verdict } from "./support/seance";
import { CALLER, mockService, prepareDevice, say } from "./support/station";
import { answerAnalyzeLexiconOnly, keepHttpOnLocalhost, seedScopes } from "./support/server";
import { overflowCulprits, overflowX, runningAnimations, smallTargets, zoomText } from "./support/targets";
import { fullyInViewport } from "./support/touch";
import { CREAM, pageBackground, smallText } from "./support/visual";
const MODES = [["night", false], ["day", true]] as const;
test.describe("key routes: axe, targets, live region, mode, contrast pairs and CSP", () => {
  for (const route of KEY_ROUTES) {
    for (const [mode, calm] of MODES) {
      const webkit = !calm ? " @webkit" : ""; // night mode on every route is also the WebKit smoke
      test(`${route.name} · ${mode}${webkit}`, async ({ page, request }, info) => {
        if (info.project.name === "webkit") await keepHttpOnLocalhost(page);
        const csp = watchCsp(page);
        await seedScopes(page, { lang: "en", calm });
        await route.open(page, request);
        await page.waitForTimeout(450);
        expect.soft(await axeIssues(page), "axe (wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa)").toEqual([]);
        expect.soft(await axeStructureIssues(page), "skip link, landmarks and one h1").toEqual([]);
        expect.soft(await smallTargets(page, route.minTarget), `targets of at least ${route.minTarget} px`).toEqual([]);
        const regions = await politeRegions(page);
        const announcers = regions.filter((r) => r.announcer);
        expect.soft(announcers, "the one Announcer region, mounted at load").toHaveLength(1);
        // Empty at mount (Announcer.test.tsx). A page that loads data (/lab) may announce it, and the region clears after 1 s.
        await expect.soft(page.locator("[data-announcer]"), "and empty once its first words have cleared").toHaveText("", { timeout: 3_000 });
        // R6.1: the Announcer is the only polite region on a route.
        const others = regions.filter((r) => !r.announcer);
        expect.soft(others.length, `other polite regions: ${describeRegions(others)}`).toBe(0);
        expect.soft(await page.locator("html").getAttribute("data-mode")).toBe(calm ? "day" : "night");
        expect.soft(await page.locator("html").getAttribute("lang")).toBe("en");
        expect.soft(await page.locator("[tabindex]").evaluateAll((els) => els.filter((e) => Number(e.getAttribute("tabindex")) > 0).length), "no positive tabindex").toBe(0);
        expect.soft(pairProblems(await shownPairs(page)), "colour pairs in use").toEqual([]);
        // ui-design visual rules 1 and 2, at the phone width: a bright page, and no text below 18 px (16 px Mono).
        if ((page.viewportSize()?.width ?? 0) <= 400) {
          expect.soft(await pageBackground(page), "the page is cream").toBe(CREAM);
          expect.soft(await smallText(page), "text below 18 px (16 px Mono)").toEqual([]);
        }
        expect.soft(() => csp.assertNone(route.name)).not.toThrow();
      });
    }
  }
});
test.describe("language, reduced motion and text zoom", () => {
  for (const route of KEY_ROUTES) {
    test(`${route.name}: <html lang> follows en, hi and ta, and the switch offers all three`, async ({ page, request }) => {
      for (const lang of ["en", "hi", "ta"] as const) {
        await page.context().clearCookies();
        await page.addInitScript(() => localStorage.clear());
        await seedScopes(page, { lang, calm: false });
        await route.open(page, request);
        await expect(page.locator("html")).toHaveAttribute("lang", lang);
        // This build hides every unreviewed hi and ta string, so what shows is English and must say so.
        if (lang !== "en") expect.soft(await unmarkedEnglish(page), `English text without lang="en" in ${lang}`).toEqual([]);
      }
    });
    for (const [why, reduced, calm] of [["prefers-reduced-motion", true, false], ["calm mode", false, true]] as const) {
      test(`${route.name}: no animation runs under ${why}`, async ({ page, request }) => {
        await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
        await seedScopes(page, { lang: "en", calm });
        await route.open(page, request);
        await page.waitForTimeout(500);
        expect(await runningAnimations(page), why).toEqual([]);
      });
    }
    test(`${route.name}: no sideways scroll at 200% text on a 360 px phone`, async ({ page, request }, info) => {
      test.skip(info.project.name !== "a11y-phone", "the 360 px phone project only");
      await seedScopes(page, { lang: "en", calm: false });
      await route.open(page, request);
      await zoomText(page, 2);
      expect(await overflowX(page), `sideways scroll caused by: ${(await overflowCulprits(page)).join(" | ")}`).toBe(0);
    });
  }
});

test.describe("one polite region while the screen changes (R6.1)", () => {
  test("replay: while a call plays with the family view declined, and when it ends", async ({ page }, info) => {
    test.skip(info.project.name !== "a11y-desktop", "one run is enough; it plays a recorded call");
    test.setTimeout(90_000);
    await seedScopes(page, { lang: "en", calm: false });
    await answerAnalyzeLexiconOnly(page);
    const watch = await watchPoliteRegions(page);
    await page.goto("/replay");
    await page.locator("button[data-script]").first().click();
    const without = page.getByRole("button", { name: "Play without family view" });
    await expect(without, "the family view is offered, and declined here").toBeVisible({ timeout: 30_000 });
    await without.click();
    await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
    for (let sample = 0; sample < 12; sample += 1) {
      await page.waitForTimeout(500);
      const others = (await politeRegions(page)).filter((r) => !r.announcer);
      expect(others.length, `extra polite regions while playing: ${describeRegions(others)}`).toBe(0);
    }
    await page.getByRole("button", { name: "End", exact: true }).click();
    await expect(page.locator("[data-announcer]"), "the end is said once, by the Announcer").toHaveText("The replay has ended.");
    await expect(page.locator("p", { hasText: "The replay has ended." })).toHaveCount(1);
    expect((await politeRegions(page)).filter((r) => !r.announcer)).toEqual([]);
    expect(await watch.max(), "never more than the Announcer, at any moment of the run").toBe(1);
  });
  test("séance standby: when this browser turns out to be unpaired", async ({ page }) => {
    const stationId = "q".repeat(16);
    const gid = "g".repeat(12);
    await seedScopes(page, { lang: "en", calm: false });
    await page.addInitScript(([id, g]) => {
      localStorage.setItem(`keen.guardian.${id}`, JSON.stringify({ stationId: id, gid: g, guardianKey: `v1.gk.${id}.${g}.mac`, nickname: "Amma", lang: "en" }));
    }, [stationId, gid] as const);
    await page.route("**/api/guardian/live", (route) => route.fulfill({ status: 401, json: { ok: false, error: "No longer paired." } }));
    const watch = await watchPoliteRegions(page);
    await page.goto("/seance");
    const note = "This browser is no longer paired with the station.";
    await expect(page.locator("[data-announcer]"), "said once, by the Announcer").toHaveText(note);
    await expect(page.locator("p", { hasText: note })).toHaveCount(1);
    await expect(page.locator("[data-announcer]")).toHaveText("", { timeout: 3_000 });
    expect((await politeRegions(page)).filter((r) => !r.announcer)).toEqual([]);
    expect(await watch.max(), "never more than the Announcer, at any moment").toBe(1);
  });
});
/** What an alertdialog must be (R6.4 to R6.6): named, described, focus on its one action and kept inside, Escape does nothing. */
async function expectAlertDialog(page: Page, name: RegExp | string): Promise<void> {
  const dialog = page.getByRole("alertdialog", { name });
  await expect(dialog).toBeVisible();
  expect(await dialog.getAttribute("aria-describedby"), "has a description").toBeTruthy();
  const inside = (): Promise<boolean> => dialog.evaluate((d) => d.contains(document.activeElement));
  expect(await inside(), "focus starts inside").toBe(true);
  expect(await page.evaluate(() => document.activeElement?.hasAttribute("data-keen-primary")), "focus is on its one action").toBe(true);
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press(i % 2 === 0 ? "Tab" : "Shift+Tab");
    expect(await inside(), `focus stays inside after key ${i + 1}`).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog, "Escape does not close it").toBeVisible();
  const announced = await page.locator("[data-announcer]").first().textContent();
  expect(announced ?? "", "the dialog is announced by its role, not by the polite region").not.toMatch(/hang up|scam|sounds like/i);
}
/** Holding Space for 2 s closes it; a shorter hold does not (R5.3, R6.6, P34). */
async function closeByKeyboardHold(page: Page, name: RegExp | string): Promise<void> {
  const dialog = page.getByRole("alertdialog", { name });
  await holdKey(page, "Space", 1_000);
  await expect(dialog, "a 1 s hold does not close it").toBeVisible();
  await holdKey(page, "Space", 2_500);
  await expect(dialog, "a 2 s hold closes it").toHaveCount(0);
}
test.describe("focus is never hidden behind a sticky bar (R4.3)", () => {
  for (const route of KEY_ROUTES.filter((r) => r.name === "replay" || r.name === "graveyard" || r.name === "station")) {
    test(`${route.name}: tabbing through every control`, async ({ page, request }) => {
      await seedScopes(page, { lang: "en", calm: false });
      await route.open(page, request);
      expect(await focusHiddenBySticky(page, 30)).toEqual([]);
    });
  }
});
test.describe("dialogs: the hang-up prompt and the keen card", () => {
  test("station: the hang-up prompt, then the keen card", async ({ page }) => {
    await prepareDevice(page);
    const service = await mockService(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Start listening" }).click();
    await service.ready();
    await service.push({ type: "hangup_request", id: "r1" });
    await expectAlertDialog(page, "Please hang up now.");
    await closeByKeyboardHold(page, "Please hang up now.");
    expect(await page.evaluate(() => document.activeElement?.tagName), "focus went back to a control, not the body").not.toBe("BODY");
    for (const line of [...CALLER, "Now transfer the money to this safe account and tell me the OTP."]) await say(page, line);
    await expectAlertDialog(page, /scam|sounds like/i);
    await closeByKeyboardHold(page, /scam|sounds like/i);
  });
  test("séance: the keen card", async ({ context, request }) => {
    const demo = await createDemo(request);
    const station = await context.newPage();
    await openStation(station, demo);
    const guardian = await openGuardian(context, demo);
    await stationSend(station, verdict(5, 90));
    await expectAlertDialog(guardian, /sounds like a scam/i);
  });
});

test.describe("the judge path, by keyboard alone", () => {
  test("Replay, the family view in a second tab, Hang up now, and the station reacts", async ({ page, context }, info) => {
    test.skip(info.project.name !== "a11y-desktop", "one run is enough; it plays a recorded call in real time");
    test.setTimeout(150_000);
    await seedScopes(page, { lang: "en", calm: false });
    await answerAnalyzeLexiconOnly(page);
    await page.goto("/replay");
    await tabTo(page, page.locator("button[data-script]").first());
    await page.keyboard.press("Enter");
    const family = page.getByRole("button", { name: "Open the family view" });
    await expect(family).toBeVisible();
    await tabTo(page, family);
    const popup = context.waitForEvent("page");
    await page.keyboard.press("Enter");
    const guardian = await popup;
    await guardian.waitForLoadState();
    const play = page.getByRole("button", { name: "Play", exact: true });
    await expect(play).not.toHaveAttribute("aria-disabled", "true", { timeout: 30_000 });
    await tabTo(page, page.getByRole("button", { name: /2/ }).first());
    await page.keyboard.press("Enter");
    await tabTo(page, play);
    await page.keyboard.press("Enter");
    const hangup = guardian.getByRole("button", { name: "Hang up now" });
    await expect(hangup).toBeVisible({ timeout: 60_000 });
    await expect(hangup).not.toHaveAttribute("aria-disabled", "true", { timeout: 60_000 });
    await guardian.bringToFront();
    await tabTo(guardian, hangup);
    await guardian.keyboard.press("Enter");
    await page.bringToFront();
    await expectAlertDialog(page, "Please hang up now.");
    await closeByKeyboardHold(page, "Please hang up now.");
  });
});
test.describe("the keen card looks the same in both modes (R1.4)", () => {
  test("séance: the card's colours, border and sizes are equal in night and day", async ({ context, request }) => {
    const looks: string[] = [];
    for (const calm of [false, true]) {
      const demo = await createDemo(request);
      const station = await context.newPage();
      await openStation(station, demo);
      const page = await context.newPage();
      await seedScopes(page, { lang: "en", calm });
      await page.goto(`${demo.path}${demo.hash}`);
      await expect(page.locator("h1").first()).toBeVisible();
      await stationSend(station, verdict(5, 90));
      const dialog = page.getByRole("alertdialog");
      await expect(dialog).toBeVisible();
      await page.waitForTimeout(450);
      looks.push(await dialog.evaluate((el) => {
        const pick = (e: Element): string => { const s = getComputedStyle(e); return [s.color, s.backgroundColor, s.borderTopColor, s.borderTopWidth, s.fontSize, s.fontFamily].join("|"); };
        return [el, el.querySelector("h2"), ...el.querySelectorAll("button")].filter((e): e is Element => e !== null).map(pick).join("\n");
      }));
      await station.close();
      await page.close();
    }
    expect(looks[1]).toBe(looks[0]);
  });
});
test.describe("Replay at stage 5 on a 360 px phone (the keen card)", () => {
  for (const [mode, calm] of MODES) {
    test(`${mode}: axe is clean, no sideways scroll, and the action is at least 64 px and fully on the screen`, async ({ page }, info) => {
      test.skip(info.project.name !== "a11y-phone", "the 360 px phone project only");
      await prepareReplayContext(page.context());
      await page.context().addInitScript((on) => {
        const settings = JSON.parse(localStorage.getItem("keen.settings") ?? "{}") as Record<string, unknown>;
        localStorage.setItem("keen.settings", JSON.stringify({ ...settings, calm: on, forParent: on }));
      }, calm);
      await answerAnalyze(page);
      await fromRandomClient(page, "**/api/sessions");
      await playReplayToKeen(page, "click");
      expect.soft(await page.locator("html").getAttribute("data-mode"), "the mode under test").toBe(calm ? "day" : "night");
      expect.soft(await axeIssues(page), "axe on the keen card").toEqual([]);
      expect.soft(await overflowX(page), (await overflowCulprits(page)).join("; ")).toBe(0);
      const action = page.getByRole("alertdialog").getByRole("button").first();
      expect.soft((await action.boundingBox())?.height ?? 0, "action height").toBeGreaterThanOrEqual(64);
      expect.soft(await fullyInViewport(page, action), "action fully in the viewport").toBe(true);
    });
  }
});
