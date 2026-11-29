import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { App } from "./App.tsx";
import { CONSENT_VERSION } from "./setup/consent.ts";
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
  it("shows the product name and the exchange status once health resolves", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true, version: "0.0.0" }))),
    );
    render(<App store={freshStore(true)} />);
    expect(screen.getByRole("heading", { name: "Keen" })).toBeDefined();
    expect(await screen.findByText("Exchange online (v0.0.0)")).toBeDefined();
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
  it("shows the station shell for an unknown path", () => {
    window.history.pushState({}, "", "/nowhere");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, version: "0.0.0" }))));
    render(<App store={freshStore(true)} />);
    expect(screen.getByRole("heading", { name: "Keen" })).toBeDefined();
  });
  it("shows the hidden spike page only at /spike", async () => {
    window.history.pushState({}, "", "/spike");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Keen listening spike" })).toBeDefined();
  });
});
