// Visual sanity (ui-design "Visual rules", 1 and 2): text is never below 18 px (16 px for Mono IDs and times),
// and the page is the cream page, never a dark one. Reads computed styles, so it sees what the person sees.
import type { Page } from "@playwright/test";
export const MIN_TEXT_PX = 18;
export const MIN_MONO_PX = 16;
/** The cream page token (#FFF8E7) as the browser reports it. */
export const CREAM = "rgb(255, 248, 231)";
export type SmallText = Readonly<{ what: string; size: number; min: number }>;
/**
 * Elements that show text below its minimum: 18 px, or 16 px where the font is the Mono face. Screen-reader-only
 * text, hidden elements, the off-screen skip link, scripts and styles are not shown, so they do not count.
 */
export async function smallText(page: Page): Promise<SmallText[]> {
  return page.evaluate(({ minText, minMono }) => {
    const out: { what: string; size: number; min: number }[] = [];
    const seen = new Set<Element>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const el = node.parentElement;
      if (el === null || seen.has(el) || (node.textContent ?? "").trim() === "") continue;
      seen.add(el);
      if (el.closest("script, style, noscript, [hidden], [inert], .sr-only, .skip-link, svg")) continue;
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      if (style.display === "none" || style.visibility === "hidden" || (box.width <= 1 && box.height <= 1)) continue;
      const mono = /mono/i.test(style.fontFamily.split(",")[0] ?? "") || /^\s*(ui-)?monospace/i.test(style.fontFamily);
      const min = mono ? minMono : minText;
      const size = parseFloat(style.fontSize);
      if (size < min) out.push({ what: `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} "${(node.textContent ?? "").trim().slice(0, 28)}"`, size, min });
    }
    return out;
  }, { minText: MIN_TEXT_PX, minMono: MIN_MONO_PX });
}
/** The page's own background (body, else the root element), as the browser reports it. */
export async function pageBackground(page: Page): Promise<string> {
  return page.evaluate(() => {
    for (const el of [document.body, document.documentElement]) {
      const colour = getComputedStyle(el).backgroundColor;
      if (colour !== "rgba(0, 0, 0, 0)" && colour !== "transparent") return colour;
    }
    return "rgba(0, 0, 0, 0)";
  });
}
