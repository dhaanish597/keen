// WCAG 3.1.2 (language of parts): English text on a Hindi or Tamil screen must say lang="en".
import type { Page } from "@playwright/test";
/** Visible text with two or more Latin words and no Indic letters, whose effective language is not English. */
export async function unmarkedEnglish(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const text = (node.textContent ?? "").trim();
      const el = node.parentElement;
      if (el === null || !/[A-Za-z]{3,}\s+[A-Za-z]{3,}/.test(text) || /[\u0900-\u097F\u0B80-\u0BFF]/.test(text)) continue;
      if (el.closest("script, style, [hidden], .sr-only, code, [data-lang-exempt]")) continue;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const lang = el.closest("[lang]")?.getAttribute("lang") ?? "";
      if (lang.toLowerCase() !== "en") out.push(`${el.tagName.toLowerCase()} lang="${lang}": "${text.slice(0, 40)}"`);
    }
    return out;
  });
}
