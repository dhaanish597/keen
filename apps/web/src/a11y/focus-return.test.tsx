// calm-accessibility 2.4 · R4.3 R4.4: focus goes back to the opener when a dialog closes, or to the
// main heading when the opener is gone; scroll-padding-bottom follows the footer height.
import { act, cleanup, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider.tsx";
import { HangupPrompt } from "../station/ui/HangupPrompt.tsx";
import { clearanceFor, returnFocus, syncFooterClearance } from "./focus-return.ts";
afterEach(() => { cleanup(); document.documentElement.style.removeProperty("--footer-clearance"); document.documentElement.style.removeProperty("--header-clearance"); });
function Host(props: Readonly<{ removeOpener?: boolean }>) {
  const [open, setOpen] = useState(false);
  const [hasOpener, setHasOpener] = useState(true);
  return (
    <I18nProvider lang="en">
      <main>
        <h1>Station</h1>
        {hasOpener ? <button type="button" onClick={() => { setOpen(true); if (props.removeOpener) setHasOpener(false); }}>open</button> : null}
        <button type="button" onClick={() => setOpen(false)}>test-close</button>
        {open ? <HangupPrompt onDismiss={() => setOpen(false)} /> : null}
      </main>
    </I18nProvider>
  );
}
describe("returnFocus", () => {
  it("focuses the opener when it is still there", () => {
    render(<main><h1>H</h1><button type="button">opener</button></main>);
    const opener = screen.getByRole("button");
    returnFocus(opener);
    expect(document.activeElement).toBe(opener);
  });
  it("focuses the main heading when the opener is gone or missing, and makes it focusable", () => {
    render(<main><h1>Heading</h1></main>);
    const gone = document.createElement("button");
    returnFocus(gone);
    const h1 = screen.getByRole("heading");
    expect(document.activeElement).toBe(h1);
    expect(h1.getAttribute("tabindex")).toBe("-1");
    (document.activeElement as HTMLElement).blur();
    returnFocus(null);
    expect(document.activeElement).toBe(h1);
  });
  it("does not throw on a page with no heading", () => {
    render(<p>nothing</p>);
    expect(() => returnFocus(null)).not.toThrow();
  });
});
describe("a closing dialog returns focus", () => {
  it("to the element that was focused before it opened", () => {
    render(<Host />);
    const opener = screen.getByRole("button", { name: "open" });
    opener.focus();
    act(() => opener.click());
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(document.activeElement).not.toBe(opener);
    act(() => screen.getByRole("button", { name: "test-close" }).click());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
  it("to the main heading when the opener left the page", () => {
    render(<Host removeOpener />);
    const opener = screen.getByRole("button", { name: "open" });
    opener.focus();
    act(() => opener.click());
    expect(screen.queryByRole("button", { name: "open" })).toBeNull();
    act(() => screen.getByRole("button", { name: "test-close" }).click());
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  });
});
describe("footer clearance (R4.3)", () => {
  it("is the tallest footer's height", () => {
    expect(clearanceFor([40, 120, 0])).toBe(120);
    expect(clearanceFor([])).toBe(0);
    expect(clearanceFor([Number.NaN, 12])).toBe(12);
  });
  it("sets --footer-clearance on <html> from the rendered footers, and zero when there is none", () => {
    const footer = document.createElement("footer");
    document.body.appendChild(footer);
    footer.getBoundingClientRect = () => ({ height: 88 }) as DOMRect;
    syncFooterClearance(document);
    expect(document.documentElement.style.getPropertyValue("--footer-clearance")).toBe("88px");
    footer.remove();
    syncFooterClearance(document);
    expect(document.documentElement.style.getPropertyValue("--footer-clearance")).toBe("0px");
  });
  it("sets --header-clearance from a sticky bar, so a focused element is not scrolled under it", () => {
    const bar = document.createElement("aside");
    bar.className = "sticky top-0";
    document.body.appendChild(bar);
    bar.getBoundingClientRect = () => ({ height: 61.2 }) as DOMRect;
    syncFooterClearance(document);
    expect(document.documentElement.style.getPropertyValue("--header-clearance")).toBe("62px");
    bar.remove();
    syncFooterClearance(document);
    expect(document.documentElement.style.getPropertyValue("--header-clearance")).toBe("0px");
  });
});
