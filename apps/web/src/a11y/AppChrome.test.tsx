// calm-accessibility 2.3 · R1.2 R4.5 R6.1: the shared chrome of every route.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppProviders } from "../AppProviders.tsx";
import { createSettingsStore } from "../settings/settings-store.ts";
import { AppChrome } from "./AppChrome.tsx";
const CONSENT = { version: 1, at: "2026-11-29T00:00:00.000Z" };
function show(path: string, consent: boolean) {
  window.history.replaceState(null, "", path);
  window.localStorage.clear();
  const store = createSettingsStore(window.localStorage);
  if (consent) store.update({ consent: CONSENT });
  render(<AppProviders store={store}><AppChrome><main><h1>Page</h1></main></AppChrome></AppProviders>);
}
beforeEach(() => window.localStorage.clear());
afterEach(() => { cleanup(); window.history.replaceState(null, "", "/"); });
describe("AppChrome", () => {
  it("puts the skip link first and mounts exactly one polite live region", () => {
    show("/graveyard", false);
    expect(document.body.querySelector("a, button, summary")?.textContent).toBe("Skip to main content");
    expect(document.querySelectorAll("[data-announcer]")).toHaveLength(1);
  });
  it.each(["/graveyard", "/lab", "/rehearsal", "/replay", "/pair"])("offers language and calm mode on %s", (path) => {
    show(path, false);
    expect(screen.getByRole("switch", { name: "Calm mode" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "தமிழ்" })).toBeTruthy();
  });
  it("offers them on the station and setup once consent is given, and not over the consent screen", () => {
    show("/", true);
    expect(screen.getByRole("switch", { name: "Calm mode" })).toBeTruthy();
    cleanup();
    show("/setup", false);
    expect(screen.queryByRole("switch", { name: "Calm mode" })).toBeNull();
  });
  it("leaves the séance to its own menu", () => {
    show("/seance/abcdefghijklmnop", false);
    expect(screen.queryByRole("switch", { name: "Calm mode" })).toBeNull();
  });
  it("draws the bright header bar with the Keen mark, 64 px tall, and links the brand home on ordinary routes", () => {
    show("/graveyard", false);
    const header = screen.getByRole("banner");
    expect(header.style.minHeight).toBe("64px");
    expect(header.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Keen" }).getAttribute("href")).toBe("/");
  });
  it("does not make the brand a link on the station or the séance, so a stray tap cannot leave a live call", () => {
    show("/", true);
    expect(screen.getByRole("banner").textContent).toBe("Keen");
    expect(screen.queryByRole("link", { name: "Keen" })).toBeNull();
    cleanup();
    show("/seance/abcdefghijklmnop", false);
    expect(screen.queryByRole("link", { name: "Keen" })).toBeNull();
  });
});
