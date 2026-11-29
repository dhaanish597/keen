import { useLayoutEffect } from "react";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { clearFallbacks, fallbackTexts } from "../i18n/fallbacks.ts";
// WCAG 3.1.2: English text on a screen whose language is Hindi or Tamil needs lang="en", or a screen
// reader speaks it with the wrong voice. `T` does it for one string; most screens draw strings with a
// plain `t()`, so the provider records every string that fell back to English and this marks the
// element that holds exactly that text.
const MARK = "data-fallback-lang";
export { clearFallbacks };
const EDGE = /^[\s·•|,;:–—-]+|[\s·•|,;:–—-]+$/g;
/** A child that is not text but says nothing in words: the pictogram drawn beside a button or link label. */
const isLetterlessElement = (n: Node): boolean => n.nodeType === Node.ELEMENT_NODE && !/\p{L}/u.test(n.textContent ?? "");
/** True when the element holds only text (and letterless pictograms), and every piece of it that has letters is a recorded fallback. */
function madeOfFallbacks(el: Element, texts: ReadonlySet<string>): boolean {
  if (el.childNodes.length === 0 || [...el.childNodes].some((n) => n.nodeType !== Node.TEXT_NODE && !isLetterlessElement(n))) return false;
  const pieces = [...el.childNodes].map((n) => (n.textContent ?? "").replace(EDGE, "")).filter((piece) => /\p{L}/u.test(piece));
  return pieces.length > 0 && pieces.every((piece) => texts.has(piece));
}
/** Sets lang="en" on an element made only of recorded fallback strings; removes a mark that no longer fits. */
export function markFallbackLang(root: ParentNode, texts: ReadonlySet<string> = fallbackTexts()): void {
  for (const el of root.querySelectorAll<HTMLElement>(`[${MARK}]`)) {
    if (!madeOfFallbacks(el, texts)) {
      el.removeAttribute("lang");
      el.removeAttribute(MARK);
    }
  }
  const walker = document.createTreeWalker(root as Node, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const el = node.parentElement;
    if (el === null || el.hasAttribute("lang") || !madeOfFallbacks(el, texts)) continue;
    el.setAttribute("lang", "en");
    el.setAttribute(MARK, "");
  }
}
/**
 * Keeps the marks current while a Hindi or Tamil screen changes. The first pass runs in a layout effect
 * and every later one in the observer's callback (a microtask), so the marks are on the page before the
 * next task and before the next paint. A timer here left a gap in which text that had just arrived (a
 * list that loaded after the heading) was English without lang="en".
 */
export function useFallbackLangMarks(): void {
  const { lang } = useI18n();
  useLayoutEffect(() => {
    const root = document.getElementById("root") ?? document.body;
    if (lang === "en") return;
    const run = (): void => markFallbackLang(root);
    // Only text and structure are watched, so setting `lang` on an element does not call this again.
    const observer = new MutationObserver(run);
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    run();
    return () => observer.disconnect();
  }, [lang]);
}
