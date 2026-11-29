import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider.tsx";
import { SoundSetting } from "./SoundSetting.tsx";
import { SettingsProvider } from "./SettingsProvider.tsx";
import { SETTINGS_KEY, applyForWhom, createSettingsStore, DEFAULT_SETTINGS, type SettingsStore } from "./settings-store.ts";
let store: SettingsStore;
beforeEach(() => { window.localStorage.clear(); store = createSettingsStore(window.localStorage); });
afterEach(cleanup);
const show = () => render(<SettingsProvider store={store}><I18nProvider lang="en" showPending><SoundSetting /></I18nProvider></SettingsProvider>);
const radio = (name: string) => screen.getByRole("radio", { name }) as HTMLInputElement;
describe("SoundSetting (the-keen R8.4)", () => {
  it("offers Calm, Full and Off as a labelled radio group, with the stored value selected", () => {
    show();
    expect(screen.getByRole("radiogroup", { name: "Sound" })).toBeDefined();
    expect(radio("Full").checked).toBe(true);
    expect(radio("Calm").checked).toBe(false);
    expect(radio("Off").checked).toBe(false);
  });
  it("defaults follow the setup answer: a parent gets Calm, 'me' gets Full", () => {
    expect(DEFAULT_SETTINGS.sound).toBe("full");
    expect(applyForWhom(DEFAULT_SETTINGS, true).sound).toBe("calm");
    expect(applyForWhom(DEFAULT_SETTINGS, false).sound).toBe("full");
    store.update(applyForWhom(store.get(), true));
    show();
    expect(radio("Calm").checked).toBe(true);
  });
  it("stores the choice in keen.settings", () => {
    show();
    fireEvent.click(radio("Calm"));
    expect(store.get().sound).toBe("calm");
    expect(JSON.parse(window.localStorage.getItem(SETTINGS_KEY) ?? "{}")).toMatchObject({ sound: "calm" });
    expect(radio("Calm").checked).toBe(true);
  });
  it("shows the off note only while Off is chosen", () => {
    show();
    expect(screen.queryByText("Sound is off. The alert card and messages still appear.")).toBeNull();
    fireEvent.click(radio("Off"));
    expect(screen.getByText("Sound is off. The alert card and messages still appear.")).toBeDefined();
    fireEvent.click(radio("Full"));
    expect(screen.queryByText("Sound is off. The alert card and messages still appear.")).toBeNull();
  });
  it("gives every option a 56 px target", () => {
    show();
    for (const label of document.querySelectorAll("label")) expect((label as HTMLElement).style.minHeight).toBe("56px");
  });
});
