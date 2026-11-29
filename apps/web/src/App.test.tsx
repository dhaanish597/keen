import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { App } from "./App.tsx";
import { CONSENT_VERSION } from "./setup/consent.ts";
import { SETUP_DONE_KEY } from "./setup/setup-done.ts";
import { createSettingsStore, type SettingsStore } from "./settings/settings-store.ts";

function freshStore(consented: boolean): SettingsStore {
  window.localStorage.clear();
  const store = createSettingsStore(window.localStorage);
  if (consented) store.update({ consent: { version: CONSENT_VERSION, at: "2026-11-29T10:00:00.000Z" } });
  return store;
}
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
  window.history.pushState({}, "", "/");
});

describe("App shell", () => {
  it("opens setup first on a new device, after consent", async () => {
    render(<App store={freshStore(true)} />);
    expect(await screen.findByRole("heading", { name: "Choose your language" })).toBeDefined();
  });
  it("opens the station once setup is done, with Start listening and the help footer", async () => {
    const store = freshStore(true);
    window.localStorage.setItem(SETUP_DONE_KEY, "1");
    render(<App store={store} />);
    expect(await screen.findByRole("button", { name: "Start listening" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Keen" })).toBeDefined();
    expect(screen.getByRole("link", { name: /1930/ }).getAttribute("href")).toBe("tel:1930");
  });
  it("shows the setup screen at /setup", async () => {
    window.history.pushState({}, "", "/setup");
    render(<App store={freshStore(true)} />);
    expect(await screen.findByRole("heading", { name: "Choose your language" })).toBeDefined();
  });
  it("opens setup at the step named in the address, for the Settings entry", async () => {
    window.history.pushState({}, "", "/setup?step=nickname");
    render(<App store={freshStore(true)} />);
    expect(await screen.findByRole("heading", { name: "Name this station" })).toBeDefined();
  });
  it("shows the consent screen before anything else when consent is missing", () => {
    for (const path of ["/", "/setup"]) {
      window.history.pushState({}, "", path);
      const view = render(<App store={freshStore(false)} />);
      expect(screen.getByRole("heading", { name: "Before Keen listens" })).toBeDefined();
      expect(screen.queryByRole("heading", { name: "Choose your language" })).toBeNull();
      view.unmount();
    }
  });
  it("shows the station for an unknown path once setup is done", async () => {
    window.history.pushState({}, "", "/nowhere");
    const store = freshStore(true);
    window.localStorage.setItem(SETUP_DONE_KEY, "1");
    render(<App store={store} />);
    expect(await screen.findByRole("button", { name: "Start listening" })).toBeDefined();
  });
  it("shows Settings at /settings with no consent screen, and without the duplicate language and display tools", async () => {
    window.history.pushState({}, "", "/settings");
    render(<App store={freshStore(false)} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Settings" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Before Keen listens" })).toBeNull();
    expect(document.querySelectorAll("aside.screen-tools")).toHaveLength(0);
    expect(screen.getAllByRole("radiogroup", { name: "Language" })).toHaveLength(1);
  });
  it("shows the hidden spike page only at /spike", async () => {
    window.history.pushState({}, "", "/spike");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Keen listening spike" })).toBeDefined();
  });
  it("does not serve the spike page in a production build: it has no consent gate and shows raw text (audit L2)", async () => {
    vi.stubEnv("DEV", false);
    vi.resetModules();
    try {
      // The choice is made when App.tsx loads (so the bundler can drop the chunk), so load it fresh.
      const { App: ProductionApp } = await import("./App.tsx");
      window.localStorage.clear();
      window.history.pushState({}, "", "/spike");
      render(<ProductionApp />);
      await screen.findByRole("heading", { level: 1 });
      expect(screen.queryByRole("heading", { name: "Keen listening spike" })).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
