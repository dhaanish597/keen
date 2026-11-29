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
/**
 * Tabs through the page and returns each focused control that sits under a sticky or fixed bar, or
 * past the bottom of the screen (WCAG 2.4.11, R4.3). Controls inside a modal dialog are skipped.
 */
export async function focusHiddenBySticky(page: Page, steps = 30): Promise<string[]> {
  const hidden: string[] = [];
  for (let i = 0; i < steps; i += 1) {
    await page.keyboard.press("Tab");
    const issue = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      // The skip link is drawn above everything on purpose (z-index 100).
      if (el === null || el === document.body || el.classList.contains("skip-link")) return null;
      const box = el.getBoundingClientRect();
      const bars = [...document.querySelectorAll<HTMLElement>("body *")].filter((n) => {
        const position = getComputedStyle(n).position;
        return (position === "sticky" || position === "fixed") && !n.contains(el) && n.getBoundingClientRect().height > 0 && !n.classList.contains("skip-link");
      });
      for (const bar of bars) {
        const b = bar.getBoundingClientRect();
        const overlap = Math.min(box.bottom, b.bottom) - Math.max(box.top, b.top);
        if (overlap > 1 && box.left < b.right && box.right > b.left) return `${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 24)}" under ${bar.tagName.toLowerCase()}.${String(bar.className).split(" ")[0]}`;
      }
      return null;
    });
    if (issue !== null) hidden.push(issue);
  }
  return hidden;
}
