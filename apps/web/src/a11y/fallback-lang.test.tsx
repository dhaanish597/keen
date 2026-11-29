// calm-accessibility 2.1 · R8.3 (WCAG 3.1.2): English shown on a Hindi or Tamil screen is marked lang="en",
// including strings drawn with a plain t().
import { cleanup, fireEvent, render, screen, act } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider, useI18n } from "../i18n/I18nProvider.tsx";
import type { Bundle } from "../i18n/t.ts";
import { clearFallbacks, markFallbackLang, useFallbackLangMarks } from "./fallback-lang.ts";
const bundle: Bundle = { en: { a: "Stay on the line", b: "Hello {name}", c: "Reviewed line" }, hi: { a: "लाइन पर रहिए", b: "नमस्ते {name}", c: "समीक्षित पंक्ति" }, ta: {} };
const pending = new Set(["hi.a", "hi.b"]);
function Screen(props: Readonly<{ mixed?: boolean }>) {
  const { t } = useI18n();
  useFallbackLangMarks();
  return (
    <main>
      <h1>{t("a")}</h1>
      <p data-testid="b">{t("b", { name: "Asha" })}</p>
      <p data-testid="c">{t("c")}</p>
      {props.mixed ? <p data-testid="mixed">before {t("a")} after</p> : null}
    </main>
  );
}
const show = (lang: "en" | "hi" | "ta", showPending: boolean, mixed = false) =>
  render(<I18nProvider lang={lang} bundle={bundle} pending={pending} showPending={showPending}><Screen mixed={mixed} /></I18nProvider>);
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
beforeEach(clearFallbacks);
afterEach(cleanup);
describe("fallback English marks", () => {
  it("marks the element of a string that fell back to English, and not one that is in the chosen language", async () => {
    show("hi", false);
    await settle();
    expect(screen.getByRole("heading").getAttribute("lang")).toBe("en");
    expect(screen.getByTestId("b").getAttribute("lang")).toBe("en");
    expect(screen.getByTestId("c").getAttribute("lang")).toBeNull();
  });
  it("marks nothing when the pending strings are shown, or in English", async () => {
    show("hi", true);
    await settle();
    expect(document.querySelectorAll("[lang]")).toHaveLength(0);
    cleanup();
    clearFallbacks();
    show("en", false);
    await settle();
    expect(document.querySelectorAll("[lang]")).toHaveLength(0);
  });
  it("marks Tamil English fallbacks too, and leaves an element with mixed content alone", async () => {
    show("ta", false, true);
    await settle();
    expect(screen.getByRole("heading").getAttribute("lang")).toBe("en");
    expect(screen.getByTestId("mixed").getAttribute("lang")).toBeNull();
  });
  it("takes the mark off when the element's text changes to something else", async () => {
    show("hi", false);
    await settle();
    const h1 = screen.getByRole("heading");
    h1.textContent = "समीक्षित पंक्ति";
    await settle();
    expect(h1.getAttribute("lang")).toBeNull();
  });
  it("never overrides a lang an element already has", () => {
    const root = document.createElement("div");
    root.innerHTML = '<p lang="hi">Stay on the line</p>';
    markFallbackLang(root, new Set(["Stay on the line"]));
    expect(root.querySelector("p")?.getAttribute("lang")).toBe("hi");
  });
  it("marks an element made of several fallback pieces joined by a middle dot", () => {
    const root = document.createElement("div");
    root.innerHTML = "<span>Digital arrest · Start here</span>";
    const span = root.querySelector("span") as HTMLElement;
    span.textContent = "";
    for (const part of ["Digital arrest", " · ", "Start here"]) span.appendChild(document.createTextNode(part));
    markFallbackLang(root, new Set(["Digital arrest", "Start here"]));
    expect(span.getAttribute("lang")).toBe("en");
    const other = document.createElement("span");
    other.appendChild(document.createTextNode("Digital arrest"));
    other.appendChild(document.createTextNode(" plus text that is not recorded"));
    root.appendChild(other);
    markFallbackLang(root, new Set(["Digital arrest"]));
    expect(other.getAttribute("lang")).toBeNull();
  });
  // E2E (a11y.spec.ts "station: <html lang> follows en, hi and ta") found `button lang="hi": "Start listening"`:
  // after the Enamel Exchange redesign every button and link draws a pictogram beside its text.
  it("marks a button or link whose text sits beside a pictogram that has no letters", () => {
    const root = document.createElement("div");
    root.innerHTML = '<button><svg aria-hidden="true"><path d="M0 0"/></svg></button><a href="/x"><svg aria-hidden="true"></svg></a>';
    for (const el of root.querySelectorAll("button, a")) el.appendChild(document.createTextNode("Start listening"));
    markFallbackLang(root, new Set(["Start listening"]));
    expect(root.querySelector("button")?.getAttribute("lang")).toBe("en");
    expect(root.querySelector("a")?.getAttribute("lang")).toBe("en");
  });
  it("leaves an element alone when a sibling element carries text of its own", () => {
    const root = document.createElement("div");
    root.innerHTML = "<button><span>समीक्षित पंक्ति</span></button>";
    root.querySelector("button")?.appendChild(document.createTextNode("Start listening"));
    markFallbackLang(root, new Set(["Start listening"]));
    expect(root.querySelector("button")?.getAttribute("lang")).toBeNull();
  });
});
function Loads() {
  const { t } = useI18n();
  const [loaded, setLoaded] = useState(false);
  useFallbackLangMarks();
  return (
    <main>
      <h1>{t("a")}</h1>
      <button type="button" onClick={() => setLoaded(true)}>load</button>
      {loaded ? <p data-testid="late">{t("b", { name: "Asha" })}</p> : null}
    </main>
  );
}
// The e2e "graveyard: <html lang> follows en, hi and ta" failed once in ta with `p lang="ta": "No scripts have
// been added yet…"`: the list arrived after the heading, and the mark was applied one timer later, so a
// reader (or a test) that looked in between saw English without lang="en". The mark must be there before
// anything else can run after the commit that drew the text (R8.3).
describe("fallback English marks are applied with the commit, not a timer later", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  it("marks the first screen before any timer runs", () => {
    render(<I18nProvider lang="ta" bundle={bundle} pending={pending} showPending={false}><Loads /></I18nProvider>);
    expect(screen.getByRole("heading").getAttribute("lang")).toBe("en");
  });
  it("marks text that arrives later in the same task as the update, before any timer runs", async () => {
    render(<I18nProvider lang="ta" bundle={bundle} pending={pending} showPending={false}><Loads /></I18nProvider>);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "load" })); });
    expect(screen.getByTestId("late").getAttribute("lang")).toBe("en");
  });
});
