// Real touch input for the android-touch project. `locator.tap()` and `touchscreen.tap()` are a touch down
// and up at once, so a press that lasts is sent through the DevTools protocol (Input.dispatchTouchEvent):
// the same events Chrome on Android gets from a finger, including its long-press gesture.
import type { CDPSession, Locator, Page } from "@playwright/test";
export type TouchSideEffects = Readonly<{
  /** `contextmenu` events seen, and how many of them the page cancelled (a cancelled one opens no menu). */
  contextMenus: number;
  contextMenusCancelled: number;
  /** What the long press selected: text, and how many times the selection changed. */
  selectedText: string;
  selectionChanges: number;
}>;
const WATCH = "__touchWatch";
/** Starts counting context menus and selection changes on the page. Call once, after the page has loaded. */
export async function watchTouchSideEffects(page: Page): Promise<void> {
  await page.evaluate((key) => {
    const state = { contextMenus: 0, contextMenusCancelled: 0, selectionChanges: 0 };
    (window as unknown as Record<string, unknown>)[key] = state;
    // A bubbling listener on window sees the event after the page's own handler, so `defaultPrevented` is final.
    window.addEventListener("contextmenu", (event) => {
      state.contextMenus += 1;
      if (event.defaultPrevented) state.contextMenusCancelled += 1;
    });
    document.addEventListener("selectionchange", () => { state.selectionChanges += 1; });
  }, WATCH);
}
export async function touchSideEffects(page: Page): Promise<TouchSideEffects> {
  return page.evaluate((key) => {
    const state = (window as unknown as Record<string, { contextMenus: number; contextMenusCancelled: number; selectionChanges: number }>)[key];
    return { ...(state ?? { contextMenus: 0, contextMenusCancelled: 0, selectionChanges: 0 }), selectedText: String(window.getSelection() ?? "") };
  }, WATCH);
}
async function centre(target: Locator): Promise<{ x: number; y: number }> {
  const box = await target.boundingBox();
  if (box === null) throw new Error("the touch target is not on the screen");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
/** A finger that stays on `target` for `ms` of real time and then lifts. */
export async function touchHold(page: Page, target: Locator, ms: number): Promise<void> {
  const { x, y } = await centre(target);
  const cdp: CDPSession = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await page.waitForTimeout(ms);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await cdp.detach();
  }
}
/** The target's bounding box is fully inside the visible viewport. */
export async function fullyInViewport(page: Page, target: Locator): Promise<boolean> {
  const box = await target.boundingBox();
  const size = page.viewportSize();
  if (box === null || size === null) return false;
  return box.x >= 0 && box.y >= 0 && box.x + box.width <= size.width + 0.5 && box.y + box.height <= size.height + 0.5;
}
