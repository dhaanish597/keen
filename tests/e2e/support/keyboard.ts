// Keyboard-only helpers (R12.2): reach a control by Tab alone, and say what has focus.
import { expect, type Locator, type Page } from "@playwright/test";
export async function focusedName(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (el === null || el === document.body) return "(body)";
    return `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}"`;
  });
}
/** Presses Tab until `target` has focus, at most `max` times; fails with the focus order it saw. */
export async function tabTo(page: Page, target: Locator, max = 40): Promise<void> {
  const seen: string[] = [];
  for (let i = 0; i < max; i += 1) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
    seen.push(await focusedName(page));
  }
  expect(false, `Tab never reached the control in ${max} presses; focus visited: ${seen.join(" > ")}`).toBe(true);
}
/** Holds a key down for `ms` (the 2 s hold of the keen card and the hang-up prompt, R5.3). */
export async function holdKey(page: Page, key: string, ms: number): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
}
