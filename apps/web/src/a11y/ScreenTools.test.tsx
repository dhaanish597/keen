// calm-accessibility 1.2 · R1.2 R8.1 R9.4: language and calm mode from every key route; the pending note.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppProviders } from "../AppProviders.tsx";
import { createSettingsStore } from "../settings/settings-store.ts";
import { ScreenTools } from "./ScreenTools.tsx";
beforeEach(() => window.localStorage.clear());
afterEach(() => { cleanup(); delete document.documentElement.dataset.mode; document.documentElement.lang = "en"; });
const show = () => {
  const store = createSettingsStore(window.localStorage);
  render(<AppProviders store={store}><ScreenTools /></AppProviders>);
  return store;
};
describe("ScreenTools", () => {
  it("is a disclosure with the language switch and the calm switch inside", () => {
    show();
    const summary = screen.getByText("Language and display");
    expect(summary.closest("summary")).not.toBeNull();
    expect(screen.getByRole("radio", { name: "English" })).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Calm mode" })).toBeTruthy();
  });
  it("the calm switch turns day mode on and off, and says so in words", () => {
    const store = show();
    const toggle = screen.getByRole("switch", { name: "Calm mode" }) as HTMLInputElement;
    act(() => toggle.click());
    expect(store.get().calm).toBe(true);
    expect(document.documentElement.dataset.mode).toBe("day");
    expect(screen.getByText("On")).toBeTruthy();
    act(() => toggle.click());
    expect(document.documentElement.dataset.mode).toBe("night");
    expect(screen.getByText("Off")).toBeTruthy();
  });
  it("the calm switch's words are 20 px and grow to 25 px (+25%) in calm mode", () => {
    const store = show();
    const label = screen.getByText("Calm mode").closest("label") as HTMLElement;
    expect(label.className).toContain("text-xl");
    act(() => store.update({ calm: true }));
    expect(label.className).toContain("text-[25px]");
    expect(label.textContent).toContain("On");
  });
  it("shows the pending note only while the chosen language has pending strings", () => {
    const store = show();
    expect(screen.queryByText(/shown in English while the translation is checked/)).toBeNull();
    act(() => store.update({ lang: "hi" }));
    expect(screen.getByText(/अनुवाद की जाँच बाकी है|English while the translation is checked/)).toBeTruthy();
  });
  it("is a plate with the language and gear pictograms beside its words, and the switch is a real checkbox", () => {
    show();
    const summary = screen.getByText("Language and display").closest("summary");
    expect(summary?.className).toContain("plate");
    expect(summary?.querySelectorAll("svg[aria-hidden='true']")).toHaveLength(2);
    const toggle = screen.getByRole("switch", { name: "Calm mode" });
    expect(toggle.tagName).toBe("INPUT");
    expect(toggle.className).toContain("switch-plate");
  });
});
