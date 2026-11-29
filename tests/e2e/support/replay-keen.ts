// Plays the default Replay call without a family view until the keen card opens, and stops there. The page
// clock is faked and driven forward in one-second steps, so a call that takes about a minute at 2x is
// over in a few seconds of real time; the real engine, the real timeline and the page's own timers still
// run, only `Date` and the timers move faster. The caller prepares the context (support/replay.ts).
import { expect, type Locator, type Page } from "@playwright/test";
const DEFAULT = '[data-script="demo-digital_arrest-en-01"]';
const MAX_STEPS = 400;
export type Input = "click" | "tap";
/** Opens /replay, picks the default call at 2x, plays it and returns once the keen card is open and has faded in. */
export async function playReplayToKeen(page: Page, input: Input): Promise<void> {
  const press = (target: Locator): Promise<void> => (input === "tap" ? target.tap() : target.click());
  await page.clock.install();
  await page.goto("/replay");
  await press(page.locator(DEFAULT));
  await press(page.getByRole("button", { name: "2×" }));
  await press(page.getByRole("button", { name: "Play without family view" }));
  const card = page.getByRole("alertdialog");
  for (let step = 0; step < MAX_STEPS && !(await card.isVisible()); step += 1) {
    await page.clock.runFor(1_000);
    await page.waitForTimeout(40); // the mocked /api/analyze answers in real time
  }
  await expect(card).toBeVisible();
  await page.waitForTimeout(450); // the card cross-fades in over 300 ms; checks must see its final colours
}
