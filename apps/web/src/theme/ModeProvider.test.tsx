// calm-accessibility 1.2 · R1.1 R8.2: <html data-mode> follows calm, <html lang> follows the language.
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider.tsx";
import { createSettingsStore } from "../settings/settings-store.ts";
import { SettingsProvider, useSettings } from "../settings/SettingsProvider.tsx";
import { ModeProvider, useMode } from "./ModeProvider.tsx";
function Show() {
  const mode = useMode();
  const { update } = useSettings();
  return <button type="button" onClick={() => update({ calm: !mode.calm, lang: "hi" })}>{mode.mode}</button>;
}
afterEach(() => { delete document.documentElement.dataset.mode; document.documentElement.lang = "en"; window.localStorage.clear(); });
describe("ModeProvider", () => {
  it("sets data-mode night by default and day when calm is on, following later changes", () => {
    const store = createSettingsStore(window.localStorage);
    render(<SettingsProvider store={store}><I18nProvider lang="en"><ModeProvider><Show /></ModeProvider></I18nProvider></SettingsProvider>);
    expect(document.documentElement.dataset.mode).toBe("night");
    act(() => screen.getByRole("button").click());
    expect(document.documentElement.dataset.mode).toBe("day");
    expect(screen.getByRole("button").textContent).toBe("day");
  });
  it("sets <html lang> from the language it is given", () => {
    const store = createSettingsStore(window.localStorage);
    render(<SettingsProvider store={store}><I18nProvider lang="ta"><ModeProvider><p>x</p></ModeProvider></I18nProvider></SettingsProvider>);
    expect(document.documentElement.lang).toBe("ta");
  });
});
