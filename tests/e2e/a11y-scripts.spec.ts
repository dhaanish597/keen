// Hindi and Tamil at calm sizes (calm-accessibility 5.2, R2.3, R5.4). The production build hides every
// unreviewed hi and ta string (R9), so this runs on the Vite dev server, where they show: it is the
// only place a long Tamil word can be seen against a 360 px button before the owner has reviewed it.
import { expect, test, type Page } from "@playwright/test";
import { overflowCulprits, overflowX, zoomText } from "./support/targets";
const CONSENT = { version: 1, at: "2026-11-29T00:00:00.000Z" };
async function open(page: Page, path: string, lang: "hi" | "ta", calm: boolean): Promise<void> {
  await page.addInitScript(([l, c, consent]) => {
    localStorage.setItem("keen.settings", JSON.stringify({ consent, lang: l, forParent: c, calm: c, sound: "off" }));
    localStorage.setItem("keen.viewer", JSON.stringify({ lang: l, calm: c, sound: "off" }));
    localStorage.setItem("keen.station", JSON.stringify({ stationId: "s".repeat(16), credential: "cred", nickname: "Amma", lang: l }));
    localStorage.setItem("keen.setup.done", "1");
  }, [lang, calm, CONSENT] as const);
  await page.route("**/api/**", (route) => route.fulfill({ status: 503, json: { ok: false, error: "offline in test" } }));
  await page.goto(path);
  await page.waitForTimeout(600);
}
/** Buttons whose label is wider than the button: text drawn outside its own border. */
async function labelsPokingOut(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("button, a.station-secondary")]
      .filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== "auto")
      .map((el) => `${(el.textContent ?? "").trim().slice(0, 30)} (${el.scrollWidth} > ${el.clientWidth})`),
  );
}
for (const lang of ["hi", "ta"] as const) {
  for (const calm of [false, true]) {
    for (const path of ["/", "/setup", "/graveyard"]) {
      test(`${lang} ${calm ? "calm" : "night"} ${path}: no sideways scroll at 360 px, also at 200% text, and no label pokes out of its button`, async ({ page }) => {
        await open(page, path, lang, calm);
        expect(await overflowX(page), `sideways scroll: ${(await overflowCulprits(page)).join(" | ")}`).toBe(0);
        expect(await labelsPokingOut(page), "labels wider than their buttons").toEqual([]);
        await zoomText(page, 2);
        expect(await overflowX(page), `at 200% text: ${(await overflowCulprits(page)).join(" | ")}`).toBe(0);
      });
    }
  }
}
