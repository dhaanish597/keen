import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { I18nProvider } from "../i18n/I18nProvider.tsx";
import { SettingsProvider } from "../settings/SettingsProvider.tsx";
import { createSettingsStore, type SettingsStore } from "../settings/settings-store.ts";
import { CONSENT_VERSION, needsConsent } from "./consent.ts";
import { ConsentGate } from "./ConsentScreen.tsx";

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, v),
  };
}
function mount(store: SettingsStore) {
  return render(
    <SettingsProvider store={store}>
      <I18nProvider lang="en" showPending>
        <ConsentGate>
          <p>station home</p>
        </ConsentGate>
      </I18nProvider>
    </SettingsProvider>,
  );
}
describe("replay link", () => {
  it("offers a quiet link to /replay before consent, and the agree button stays the only button", () => {
    mount(createSettingsStore(memoryStorage()));
    const link = screen.getByRole("link", { name: "See a replay" });
    expect(link.getAttribute("href")).toBe("/replay");
    expect(screen.getAllByRole("button", { name: "I agree" })).toHaveLength(1);
    cleanup();
  });
});
let getUserMedia: ReturnType<typeof vi.fn>;
beforeEach(() => {
  getUserMedia = vi.fn();
  Object.defineProperty(window.navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(window.navigator, "mediaDevices");
});

describe("consent gate (live-station R1)", () => {
  it("shows the consent screen first when no consent is stored, and not the station", () => {
    mount(createSettingsStore(memoryStorage()));
    expect(screen.getByRole("heading", { name: "Before Keen listens" })).toBeDefined();
    expect(screen.queryByText("station home")).toBeNull();
  });
  it("states every required fact", () => {
    mount(createSettingsStore(memoryStorage()));
    const text = document.body.textContent ?? "";
    expect(text).toMatch(/browser's own speech service/);
    expect(text).toMatch(/Groq or Workers AI/);
    expect(text).toMatch(/does not record or store the call/);
    expect(text).toMatch(/only audio it keeps is a family message you may record, on this device/);
    expect(text).toMatch(/family are paired with this station, they can read the redacted text of the call/);
    expect(text).toMatch(/calls you are part of/);
    expect(text).toMatch(/Laws on monitoring calls/);
    expect(text).toMatch(/not legal advice/);
  });
  it("never asks for the microphone before I agree, or when I agree", () => {
    mount(createSettingsStore(memoryStorage()));
    expect(getUserMedia).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "I agree" }));
    expect(getUserMedia).not.toHaveBeenCalled();
  });
  it("stores the consent version and date on I agree, then shows the station", () => {
    const store = createSettingsStore(memoryStorage());
    mount(store);
    fireEvent.click(screen.getByRole("button", { name: "I agree" }));
    expect(store.get().consent?.version).toBe(CONSENT_VERSION);
    expect(Number.isNaN(Date.parse(store.get().consent?.at ?? ""))).toBe(false);
    expect(screen.getByText("station home")).toBeDefined();
  });
  it("skips the screen when the current version was already agreed", () => {
    const store = createSettingsStore(memoryStorage());
    store.update({ consent: { version: CONSENT_VERSION, at: "2026-11-29T10:00:00.000Z" } });
    mount(store);
    expect(screen.getByText("station home")).toBeDefined();
    expect(screen.queryByRole("button", { name: "I agree" })).toBeNull();
  });
  it("asks again when the stored version is older or newer", () => {
    for (const version of [CONSENT_VERSION - 1, CONSENT_VERSION + 1]) {
      const store = createSettingsStore(memoryStorage());
      store.update({ consent: { version, at: "2026-11-29T10:00:00.000Z" } });
      const view = mount(store);
      expect(screen.getByRole("button", { name: "I agree" })).toBeDefined();
      view.unmount();
    }
  });
  it("needsConsent compares versions exactly", () => {
    expect(needsConsent(null)).toBe(true);
    expect(needsConsent({ version: CONSENT_VERSION, at: "x" })).toBe(false);
    expect(needsConsent({ version: CONSENT_VERSION + 1, at: "x" })).toBe(true);
  });
  it("offers official help and an agree plate that is 64 px or taller", () => {
    mount(createSettingsStore(memoryStorage()));
    expect(screen.getByRole("link", { name: /1930/ }).getAttribute("href")).toBe("tel:1930");
    const agree = screen.getByRole("button", { name: "I agree" });
    expect(agree.style.minHeight).toBe("64px");
    expect(agree.classList.contains("btn-plate")).toBe(true);
  });
});

describe("consent screen, visual first (S1)", () => {
  const SHORT = [
    "Your browser turns speech into text",
    "Numbers are hidden before anything is sent",
    "Paired family can read the call text",
    "No call audio is kept",
    "Only for calls you are part of",
    "Follow your local law on call monitoring",
    "Not legal advice. It can be wrong. It never hangs up for you",
  ];
  it("shows one short plate per required point, each with a pictogram", () => {
    mount(createSettingsStore(memoryStorage()));
    const rows = screen.getAllByTestId("consent-point");
    expect(rows).toHaveLength(7);
    rows.forEach((row, i) => {
      expect(row.textContent).toContain(SHORT[i]);
      expect(row.querySelector("svg")).not.toBeNull();
      expect(row.classList.contains("plate")).toBe(true);
    });
  });
  it("keeps the full sentences in a More disclosure, closed by default", () => {
    mount(createSettingsStore(memoryStorage()));
    const details = document.querySelector("details") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")?.textContent).toBe("More about this");
    expect(details.textContent).toMatch(/Laws on monitoring calls/);
    expect(details.textContent).toMatch(/up to 60 minutes|60 minutes/);
  });
  it("offers three language plates with a glyph and the language name", () => {
    mount(createSettingsStore(memoryStorage()));
    const group = screen.getByRole("group", { name: "Language" });
    const plates = [...group.querySelectorAll("button")];
    expect(plates.map((b) => b.getAttribute("lang"))).toEqual(["en", "hi", "ta"]);
    expect(plates.map((b) => b.querySelector("[data-glyph]")?.textContent)).toEqual(["A", "अ", "அ"]);
    expect(screen.getByRole("button", { name: "English" }).getAttribute("aria-pressed")).toBe("true");
  });
  it("shows See a replay as a secondary plate with a ticket pictogram", () => {
    mount(createSettingsStore(memoryStorage()));
    const link = screen.getByRole("link", { name: "See a replay" });
    expect(link.classList.contains("plate")).toBe(true);
    expect(link.querySelector("svg")).not.toBeNull();
  });
  it("has one hero illustration that is decorative", () => {
    mount(createSettingsStore(memoryStorage()));
    const hero = document.querySelector("[data-hero='consent']");
    expect(hero?.getAttribute("aria-hidden")).toBe("true");
  });
});
