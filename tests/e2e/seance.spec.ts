// The séance end to end (seance-view T5.1): a demo session on the real Worker, the station played by
// a page, the guardian in a second tab on a 360 px phone. Run: pnpm exec playwright test tests/e2e/seance
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { alert, createDemo, ensureWorker, openGuardian, openStation, say, stationHangups, stationSend, stopWorker, verdict, type Demo } from "./support/seance";
test.describe.configure({ mode: "serial" });
test.beforeAll(async () => { await ensureWorker(); });
test.afterAll(() => { stopWorker(); });
// The séance reads the viewer scope (calm-accessibility 1.2), not the station's keen.settings.
const settings = (calm: boolean): string => JSON.stringify({ lang: "en", calm, sound: "off" });
async function axeIssues(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}
type Rig = Readonly<{ station: Page; guardian: Page; demo: Demo }>;
async function rig(browserCtx: import("@playwright/test").BrowserContext, request: import("@playwright/test").APIRequestContext, calm: boolean): Promise<Rig> {
  await browserCtx.addInitScript((value) => { if (window.localStorage.getItem("keen.viewer") === null) window.localStorage.setItem("keen.viewer", value); }, settings(calm));
  const demo = await createDemo(request);
  const station = await browserCtx.newPage();
  await openStation(station, demo);
  const guardian = await openGuardian(browserCtx, demo);
  await expect(guardian.getByRole("heading", { level: 1, name: "Demo's call" })).toBeVisible();
  return { station, guardian, demo };
}
const stages: readonly (readonly [3 | 4 | 5, number, string])[] = [[3, 55, "Told to keep it secret"], [4, 65, "Pushed to act fast"], [5, 90, "Asking for money or codes"]];
test.describe("the séance on a 360 px phone", () => {
  test("night: follows the call from stage 0 to 5, shows the taar, asks the station to hang up, then the deleted state", async ({ context, request }) => {
    const { station, guardian } = await rig(context, request, false);
    await expect(guardian.getByText("Practice call: this is a Replay, not a real call.")).toBeVisible();
    await expect(guardian.getByText("Nothing worrying heard yet.").first()).toBeVisible();
    expect(await axeIssues(guardian), "stage 0").toEqual([]);
    await say(station, "This is the Cyber Crime Branch calling about your account 9876543210", 1);
    await expect(guardian.getByText("This is the Cyber Crime Branch calling about your account hidden")).toBeVisible();
    for (const [stage, risk, label] of stages) {
      await stationSend(station, verdict(stage, risk));
      // The room sends one alert per guardian per 60 s (switchboard R10), so only the first shows a banner.
      if (stage === 3) await alert(station, 3);
      if (stage === 4) await say(station, "You must act now or it will be too late", 2);
      if (stage < 5) {
        await expect(guardian.getByText(`Risk ${risk} of 100`)).toBeVisible();
        await expect(guardian.getByText(`Stage ${stage} of 5: ${label}`, { exact: true }).first()).toBeAttached();
        if (stage === 3) {
          await expect(guardian.getByRole("alert")).toContainText("Stage 3");
          await expect(guardian.getByRole("alert")).toContainText(label);
          expect(await axeIssues(guardian), "stage 3").toEqual([]);
        }
        if (stage === 4) {
          await expect(guardian.locator("mark")).toHaveText("act now");
          expect(await axeIssues(guardian), "stage 4").toEqual([]);
        }
      }
    }
    await expect(guardian.getByRole("alertdialog")).toBeVisible();
    await expect(guardian.getByRole("heading", { name: "Demo's call sounds like a scam." })).toBeVisible();
    await guardian.waitForTimeout(500); // the card cross-fades in over 300 ms; axe must see its final colours
    expect(await axeIssues(guardian), "stage 5").toEqual([]);
    await guardian.getByRole("alertdialog").getByRole("button", { name: "Hang up now" }).click();
    await expect(guardian.getByRole("alertdialog").getByText("Keen showed Demo your message.")).toBeVisible();
    expect(await stationHangups(station)).toBe(1);
    await stationSend(station, { type: "end_session" });
    await expect(guardian.getByRole("heading", { level: 1, name: "This call has ended" })).toBeVisible();
    await expect(guardian.getByText("Keen has deleted what it heard on this call.")).toBeVisible();
    await expect(guardian.getByText("Cyber Crime Branch")).toHaveCount(0);
    await expect(guardian.getByRole("link", { name: /1930/ })).toBeVisible();
  });
  test("calm mode: axe is clean at stages 0, 3, 4 and 5, and no ambient layer is drawn", async ({ context, request }) => {
    const { station, guardian } = await rig(context, request, true);
    expect(await axeIssues(guardian), "calm stage 0").toEqual([]);
    for (const [stage, risk] of stages) {
      await stationSend(station, verdict(stage, risk));
      if (stage === 3) await alert(station, 3);
      if (stage === 4) await say(station, "You must act now or it will be too late", 2);
      await expect(guardian.getByText(`Stage ${stage} of 5`).first()).toBeAttached();
      await expect(guardian.locator("[data-layer]")).toHaveCount(0);
      if (stage === 5) await guardian.waitForTimeout(500);
      expect(await axeIssues(guardian), `calm stage ${stage}`).toEqual([]);
    }
    await expect(guardian.locator("section[aria-labelledby=seance-meter-title] [data-lamp]")).toHaveCount(5);
  });
  test("reduced motion: no grain, vignette or fog at stage 3, but the lamps stay", async ({ context, request }) => {
    const { station, guardian } = await rig(context, request, false);
    await guardian.emulateMedia({ reducedMotion: "reduce" });
    await stationSend(station, verdict(3, 55));
    await expect(guardian.getByText("Stage 3 of 5").first()).toBeVisible();
    await expect(guardian.locator("[data-layer]")).toHaveCount(0);
    await expect(guardian.locator("section[aria-labelledby=seance-meter-title] [data-lamp]")).toHaveCount(5);
  });
  test("night: layers sit behind the text plate at stage 3, and the page does not scroll sideways at 360 px", async ({ context, request }) => {
    const { station, guardian } = await rig(context, request, false);
    await stationSend(station, verdict(3, 55));
    await expect(guardian.locator("[data-layer]")).toHaveCount(3);
    await expect(guardian.locator("[data-plate] [data-layer]")).toHaveCount(0);
    const overflow = await guardian.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const small = await guardian.getByRole("button", { name: "Hang up now" }).boundingBox();
    expect(small?.height ?? 0).toBeGreaterThanOrEqual(56);
  });
  test("the demo token and the call leave nothing in localStorage, and the token is not in the address", async ({ context, request }) => {
    const { station, guardian, demo } = await rig(context, request, false);
    await say(station, "hello there", 1);
    await expect(guardian.getByText("hello there")).toBeVisible();
    const stored = await guardian.evaluate(() => ({ local: { ...window.localStorage }, session: { ...window.sessionStorage } }));
    expect(JSON.stringify(stored.local)).not.toMatch(/seance|v2\.g\.|hello there/i);
    expect(JSON.stringify(stored.session)).not.toMatch(/v2\.g\.|hello there/);
    expect(Object.keys(stored.session)).not.toContain(`keen.seance.${demo.sessionId}`);
    expect(guardian.url()).not.toContain("#t=");
    expect(guardian.url()).toContain(`/seance/${demo.sessionId}`);
  });
  test("/pair opens the pairing page outside the consent gate, and /seance opens standby", async ({ page }) => {
    await page.goto("/pair");
    await expect(page.getByRole("heading", { name: "Pair with a Keen station" })).toBeVisible();
    await page.goto("/seance");
    await expect(page.getByRole("heading", { level: 1, name: "Waiting for a call" })).toBeVisible();
    await page.getByText("More", { exact: true }).click();
    await expect(page.getByText(/Telegram alone is also enough/)).toBeVisible();
    expect(await axeIssues(page), "standby").toEqual([]);
  });
});
