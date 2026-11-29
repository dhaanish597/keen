import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { I18nProvider } from "../i18n/I18nProvider.tsx";
import { SettingsProvider } from "../settings/SettingsProvider.tsx";
import { createSettingsStore, DEFAULT_SETTINGS } from "../settings/settings-store.ts";
import { KEEN_ACTION_MIN_PX, KeenCard, type KeenCardProps } from "./KeenCard.tsx";
import { HOLD_MS } from "./hold.ts";

const BUNDLE = {
  en: {
    "t.headline": "{name}'s call sounds like a scam.",
    "t.line1": "Hang up and call your family.",
    "t.line2": "Real officials let you call back.",
    "t.hold": "Hold to close",
    "t.press": "Hang up now",
    "t.folklore": "The keen",
    "keen.card.action": "Hold to close",
    "keen.card.hold_hint": "Keep holding",
    "keen.card.hold_progress": "{percent}%",
  },
  hi: {},
  ta: {},
};
const noop = () => undefined;
function card(over: Partial<KeenCardProps> = {}): KeenCardProps {
  return {
    headlineKey: "t.headline",
    lineKeys: ["t.line1", "t.line2"],
    params: { name: "Amma" },
    action: { labelKey: "t.hold", kind: "hold_close", onActivate: noop },
    onClose: noop,
    ...over,
  };
}
function ui(props: KeenCardProps) {
  return (
    <I18nProvider lang="en" bundle={BUNDLE} pending={new Set()} showPending>
      <KeenCard {...props} />
    </I18nProvider>
  );
}
const dialog = () => screen.getByRole("alertdialog");
const action = () => screen.getByRole("button", { name: /Hold to close/ });
function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}
function matchMedia(reduced: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduced && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: noop,
    removeEventListener: noop,
  }));
}
/** useId values differ between renders; replace each by its order of appearance. */
function withoutGeneratedIds(html: string): string {
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1] ?? "");
  return ids.reduce((out, id, index) => out.split(id).join(`ID${index}`), html);
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("KeenCard structure", () => {
  it("is a modal alertdialog labelled by the headline and described by the other lines", () => {
    render(ui(card()));
    expect(dialog().getAttribute("aria-modal")).toBe("true");
    expect(screen.getByRole("alertdialog", { name: "Amma's call sounds like a scam." })).toBeDefined();
    const described = dialog().getAttribute("aria-describedby")?.split(" ") ?? [];
    expect(described.map((id) => document.getElementById(id)?.textContent)).toEqual([
      "Hang up and call your family.",
      "Real officials let you call back.",
    ]);
  });
  it("shows the headline at 44 px, a 16 px black border, and an action at least 64 px high", () => {
    render(ui(card()));
    expect(KEEN_ACTION_MIN_PX).toBe(64);
    expect(screen.getByRole("heading").style.fontSize).toBe("44px");
    expect(dialog().style.borderWidth).toBe("16px");
    expect(dialog().className).toContain("border-mourning"); // --color-mourning is #000000 (pairs.prop.test.ts)
    expect(action().style.minHeight).toBe("64px");
  });
  it("moves focus to the action when it opens", () => {
    render(ui(card()));
    expect(document.activeElement).toBe(action());
  });
  it("returns focus to the element that had it before the card opened", () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const view = render(ui(card()));
    view.unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });
  it("shows the secondary folklore label when given and uses no IM Fell type", () => {
    render(ui(card({ secondaryLabelKey: "t.folklore" })));
    expect(screen.getByText("The keen")).toBeDefined();
    expect(dialog().innerHTML).not.toMatch(/im fell|wordmark/i);
  });
  it("keeps focus inside the card when Tab is pressed on its only control", () => {
    render(ui(card()));
    fireEvent.keyDown(action(), { key: "Tab" });
    expect(document.activeElement).toBe(action());
  });
  it("renders identically in calm and night modes", () => {
    const html = (calm: boolean) => {
      const store = createSettingsStore(window.localStorage);
      store.update({ ...DEFAULT_SETTINGS, calm });
      const view = render(<SettingsProvider store={store}>{ui(card())}</SettingsProvider>);
      const out = withoutGeneratedIds(view.container.innerHTML);
      view.unmount();
      return out;
    };
    expect(html(true)).toBe(html(false));
  });
});

describe("KeenCard closing (R3)", () => {
  it("ignores Escape and taps outside", () => {
    const onClose = vi.fn();
    const view = render(ui(card({ onClose })));
    fireEvent.keyDown(dialog(), { key: "Escape" });
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.pointerDown(view.container);
    fireEvent.click(document.body);
    advance(60_000);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeNull();
  });
  it("stays open at 1,900 ms and closes once at 2,000 ms of holding", () => {
    const onClose = vi.fn();
    render(ui(card({ onClose })));
    fireEvent.pointerDown(action());
    advance(1_900);
    expect(onClose).not.toHaveBeenCalled();
    advance(HOLD_MS - 1_900 + 50);
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.pointerUp(action());
    advance(5_000);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it.each([
    ["pointer up", (el: Element) => fireEvent.pointerUp(el)],
    ["pointer leave", (el: Element) => fireEvent.pointerLeave(el)],
    ["pointer cancel", (el: Element) => fireEvent.pointerCancel(el)],
    ["blur", (el: Element) => fireEvent.blur(el)],
  ])("%s before 2 s resets the hold and keeps the card open", (_name, release) => {
    const onClose = vi.fn();
    render(ui(card({ onClose })));
    fireEvent.pointerDown(action());
    advance(1_500);
    release(action());
    advance(5_000);
    expect(onClose).not.toHaveBeenCalled();
  });
  it("closes after holding Enter or Space for 2 s, and ignores key repeat", () => {
    const onClose = vi.fn();
    render(ui(card({ onClose })));
    fireEvent.keyDown(action(), { key: "Enter" });
    advance(1_000);
    fireEvent.keyDown(action(), { key: "Enter", repeat: true });
    advance(1_100);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("a released key before 2 s cancels the hold", () => {
    const onClose = vi.fn();
    render(ui(card({ onClose })));
    fireEvent.keyDown(action(), { key: " " });
    advance(1_000);
    fireEvent.keyUp(action(), { key: " " });
    advance(5_000);
    expect(onClose).not.toHaveBeenCalled();
  });
  it("does not close when the page is hidden mid-hold", () => {
    const onClose = vi.fn();
    render(ui(card({ onClose })));
    fireEvent.pointerDown(action());
    advance(1_000);
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    advance(5_000);
    expect(onClose).not.toHaveBeenCalled();
  });
  it("shows progress as text and a fill; the hint is plain text, not a live region (R6.4)", () => {
    render(ui(card()));
    expect(screen.queryByText("Keep holding")).toBeNull();
    fireEvent.pointerDown(action());
    advance(1_000);
    const hint = screen.getByText("Keep holding");
    expect(hint.getAttribute("role")).toBeNull();
    expect(hint.getAttribute("aria-live")).toBeNull();
    expect(screen.getByText("50%")).toBeDefined();
    expect(screen.getByTestId("keen-hold-fill").style.width).toBe("50%");
    advance(500);
    expect(screen.getByText("Keep holding")).toBe(hint);
  });
});

describe("KeenCard motion", () => {
  it("fades in over 300 ms by default", () => {
    matchMedia(false);
    render(ui(card()));
    expect(dialog().className).toContain("keen-card-fade");
  });
  it("skips the fade under reduced motion", () => {
    matchMedia(true);
    render(ui(card()));
    expect(dialog().className).not.toContain("keen-card-fade");
  });
});

describe("KeenCard press action (séance)", () => {
  it("runs onActivate on a press and closes only through the separate hold area", () => {
    const onClose = vi.fn();
    const onActivate = vi.fn();
    render(ui(card({ onClose, action: { labelKey: "t.press", kind: "press", onActivate } })));
    fireEvent.click(screen.getByRole("button", { name: "Hang up now" }));
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    const hold = screen.getByRole("button", { name: /Hold to close/ });
    fireEvent.pointerDown(hold);
    advance(2_100);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledTimes(1);
  });
  it("focuses the press action on open and keeps Tab inside the two controls", () => {
    render(ui(card({ action: { labelKey: "t.press", kind: "press", onActivate: noop } })));
    const press = screen.getByRole("button", { name: "Hang up now" });
    const hold = screen.getByRole("button", { name: /Hold to close/ });
    expect(document.activeElement).toBe(press);
    hold.focus();
    fireEvent.keyDown(hold, { key: "Tab" });
    expect(document.activeElement).toBe(press);
    fireEvent.keyDown(press, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(hold);
  });
});
describe("KeenCard séance options (seance-view R7.4, D52)", () => {
  const press = { labelKey: "t.press", kind: "press" as const, onActivate: noop };
  it("can label the hold area for closing a false alarm", () => {
    render(ui(card({ action: press, closeLabelKey: "t.folklore" })));
    expect(screen.getByRole("button", { name: /The keen/ })).toBeDefined();
    expect(screen.queryByRole("button", { name: /Hold to close/ })).toBeNull();
  });
  it("can disable the press action: it keeps focus and does not activate", () => {
    const onActivate = vi.fn();
    render(ui(card({ action: { ...press, onActivate, disabled: true } })));
    const button = screen.getByRole("button", { name: "Hang up now" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button);
    expect(onActivate).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button);
  });
  it("keeps a disabled action reachable by its text: it is still in the card and still labelled", () => {
    render(ui(card({ action: { ...press, disabled: true } })));
    expect(dialog().textContent).toContain("Hang up now");
  });
  it("has no live region inside it: the alertdialog role announces the card (R6.1, R6.4)", () => {
    render(ui(card()));
    expect(dialog().querySelectorAll('[aria-live], [role="status"], [role="log"], [role="alert"]')).toHaveLength(0);
    expect(document.getElementById(dialog().getAttribute("aria-describedby")?.split(" ")[1] ?? "")?.getAttribute("aria-live")).toBeNull();
  });
});
describe("KeenCard, enamel (S4)", () => {
  it("shows the stage-5 pictogram above the headline in ink, not in the danger red", () => {
    render(ui(card()));
    const glyph = screen.getByTestId("keen-glyph");
    expect(glyph.compareDocumentPosition(screen.getByRole("heading")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(glyph.querySelector("[data-stage='5']")).not.toBeNull();
    expect(glyph.innerHTML).toContain("var(--color-ink)");
    expect(glyph.innerHTML).not.toContain("var(--color-danger)");
    expect(glyph.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
  it("fills the rim of the hold button as it is held, with no countdown number", () => {
    render(ui(card()));
    const rim = screen.getByTestId("keen-hold-rim");
    expect(rim.classList.contains("keen-rim")).toBe(true);
    expect(rim.style.getPropertyValue("--hold")).toBe("0%");
    fireEvent.pointerDown(action());
    advance(1_000);
    expect(rim.style.getPropertyValue("--hold")).toBe("50%");
    expect(document.body.textContent).not.toMatch(/\b[12]\s*s\b|second/i);
    fireEvent.pointerUp(action());
    expect(rim.style.getPropertyValue("--hold")).toBe("0%");
  });
});
