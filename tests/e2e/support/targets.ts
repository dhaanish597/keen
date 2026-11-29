// Target size (R5.1, R5.2), sideways scroll at 200% text (R5.4) and running animations (R7.1).
import type { Page } from "@playwright/test";
export type SmallTarget = Readonly<{ what: string; width: number; height: number }>;
/**
 * Visible controls smaller than `min` CSS px in either direction. A radio or checkbox inside a label
 * is measured as its label, which is what a finger hits. The skip link is measured once it has focus.
 */
export async function smallTargets(page: Page, min: number): Promise<SmallTarget[]> {
  return page.evaluate((limit) => {
    const selector = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="switch"], [role="link"]';
    const out: { what: string; width: number; height: number }[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      if (el.classList.contains("skip-link")) continue;
      const own = el.getBoundingClientRect();
      const label = el instanceof HTMLInputElement ? el.closest("label") : null;
      const box = label ? label.getBoundingClientRect() : own;
      const style = getComputedStyle(el);
      if ((own.width === 0 && own.height === 0) || style.visibility === "hidden" || style.display === "none") continue;
      if (el.closest("[inert], [hidden]")) continue;
      if (Math.round(box.width) < limit || Math.round(box.height) < limit) {
        const name = el.getAttribute("aria-label") ?? (el.textContent ?? "").trim().slice(0, 30);
        out.push({ what: `${el.tagName.toLowerCase()} "${name}"`, width: Math.round(box.width), height: Math.round(box.height) });
      }
    }
    return out;
  }, min);
}
/** Doubles every element's font size, as the system text-size setting does: layout stays in CSS px. */
export async function zoomText(page: Page, factor: number): Promise<void> {
  await page.evaluate((f) => {
    // Read every size first: a child's computed size would otherwise include its parent's change.
    const all = [...document.querySelectorAll<HTMLElement>("body, body *")].map((el) => [el, parseFloat(getComputedStyle(el).fontSize)] as const);
    for (const [el, size] of all) if (Number.isFinite(size) && size > 0) el.style.setProperty("font-size", `${size * f}px`, "important");
  }, factor);
}
export async function overflowX(page: Page): Promise<number> {
  return page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
}
/** The elements whose right edge is past the viewport: what makes the page scroll sideways. */
export async function overflowCulprits(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const limit = document.documentElement.clientWidth;
    return [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((el) => el.getBoundingClientRect().right > limit + 0.5 && getComputedStyle(el).position !== "fixed")
      .slice(0, 6)
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} right=${Math.round(el.getBoundingClientRect().right)} "${(el.textContent ?? "").trim().slice(0, 24)}"`);
  });
}
/** Animations and transitions that are running (or pending) right now. */
export async function runningAnimations(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    document.getAnimations().filter((a) => a.playState === "running" || a.playState === "pending").map((a) => {
      const target = a.effect instanceof KeyframeEffect ? a.effect.target : null;
      return `${(a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? "animation"} on ${target instanceof Element ? target.tagName.toLowerCase() + (target.className ? `.${String(target.className).split(" ")[0]}` : "") : "?"}`;
    }),
  );
}
