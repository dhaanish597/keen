import { useEffect } from "react";
// Where focus goes when a dialog closes (R4.4), and room for a focused element above the footer (R4.3).
/** The opener if it is still on the page, otherwise the screen's main heading. */
export function returnFocus(opener: HTMLElement | null, doc: Document = document): void {
  if (opener !== null && opener !== doc.body && opener.isConnected && !(opener instanceof HTMLButtonElement && opener.disabled)) {
    opener.focus();
    return;
  }
  const heading = doc.querySelector<HTMLElement>("main h1") ?? doc.querySelector<HTMLElement>("h1");
  if (heading === null) return;
  if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
  heading.focus();
}
/** Records what had focus when the dialog mounted and gives it back when it unmounts. */
export function useFocusReturn(): void {
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    return () => returnFocus(opener);
  }, []);
}
/** The height of the tallest footer; zero for none. */
export function clearanceFor(heights: readonly number[]): number {
  return heights.reduce((tallest, h) => (Number.isFinite(h) && h > tallest ? h : tallest), 0);
}
/** Sets `--footer-clearance` and `--header-clearance` on <html>; index.css uses them as `scroll-padding-bottom` and `-top`. */
export function syncFooterClearance(doc: Document): void {
  const heights = [...doc.querySelectorAll("footer")].map((footer) => footer.getBoundingClientRect().height);
  doc.documentElement.style.setProperty("--footer-clearance", `${Math.ceil(clearanceFor(heights))}px`);
  // A sticky bar at the top (the Replay label) hides a focused element that scrolls under it.
  const bars = [...doc.querySelectorAll<HTMLElement>(".sticky, [data-sticky]")].map((bar) => bar.getBoundingClientRect().height);
  doc.documentElement.style.setProperty("--header-clearance", `${Math.ceil(clearanceFor(bars))}px`);
}
/** Keeps the clearance current while the page changes size. */
export function useFooterClearance(): void {
  useEffect(() => {
    syncFooterClearance(document);
    const onResize = (): void => syncFooterClearance(document);
    window.addEventListener("resize", onResize);
    const observer = typeof MutationObserver === "function" ? new MutationObserver(onResize) : null;
    observer?.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.removeEventListener("resize", onResize);
      observer?.disconnect();
    };
  }, []);
}
