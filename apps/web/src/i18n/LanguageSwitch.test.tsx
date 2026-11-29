// calm-accessibility 2.1 · R8.1 R8.2 R8.4: three options in their own scripts, locked while listening.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppProviders } from "../AppProviders.tsx";
import { setListening } from "../a11y/listening.ts";
import { createSettingsStore } from "../settings/settings-store.ts";
import { LanguageSwitch } from "./LanguageSwitch.tsx";
beforeEach(() => window.localStorage.clear());
afterEach(() => { cleanup(); act(() => setListening(false)); document.documentElement.lang = "en"; });
const show = () => {
  const store = createSettingsStore(window.localStorage);
  render(<AppProviders store={store}><LanguageSwitch /></AppProviders>);
  return store;
};
describe("LanguageSwitch", () => {
  it("offers English, Hindi and Tamil in their own scripts, each with its own lang attribute", () => {
    show();
    for (const [name, lang] of [["English", "en"], ["हिन्दी", "hi"], ["தமிழ்", "ta"]] as const) {
      const radio = screen.getByRole("radio", { name });
      expect(radio).toBeTruthy();
      expect(screen.getByText(name).closest("[lang]")?.getAttribute("lang")).toBe(lang);
    }
  });
  it("saves the choice, and <html lang> follows it", () => {
    const store = show();
    act(() => screen.getByRole("radio", { name: "தமிழ்" }).click());
    expect(store.get().lang).toBe("ta");
    expect(document.documentElement.lang).toBe("ta");
    expect((screen.getByRole("radio", { name: "தமிழ்" }) as HTMLInputElement).checked).toBe(true);
  });
  it("is disabled with the reason settings.lang.locked while the station is listening", () => {
    show();
    act(() => setListening(true));
    const radio = screen.getByRole("radio", { name: "हिन्दी" }) as HTMLInputElement;
    expect(radio.disabled).toBe(true);
    expect(screen.getByRole("radiogroup").getAttribute("aria-describedby")).toBeTruthy();
    expect(screen.getByText("The language can't change while Keen is listening.")).toBeTruthy();
  });
  it("is enabled and shows no reason when nothing is listening", () => {
    show();
    expect((screen.getByRole("radio", { name: "हिन्दी" }) as HTMLInputElement).disabled).toBe(false);
    expect(screen.queryByText("The language can't change while Keen is listening.")).toBeNull();
  });
});
