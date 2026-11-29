import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../AppProviders.tsx";
import { createSettingsStore, SETTINGS_KEY } from "../settings/settings-store.ts";
import { FakeWebSocket } from "../switchboard/fake-websocket.ts";
import SeanceRoute from "./SeanceRoute.tsx";
const SID = "abcdefghijklmnop";
beforeEach(() => { FakeWebSocket.reset(); window.localStorage.clear(); window.sessionStorage.clear(); vi.stubGlobal("WebSocket", FakeWebSocket); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const show = () => render(<AppProviders store={createSettingsStore(window.localStorage)}><SeanceRoute /></AppProviders>);
describe("SeanceRoute (seance-view R1, R2)", () => {
  it("a bad path or fragment shows the expired screen and never connects", () => {
    window.history.replaceState(null, "", "/seance/not-an-id#t=abc");
    show();
    expect(screen.getByRole("heading", { level: 1, name: "This link no longer works" })).toBeDefined();
    expect(FakeWebSocket.instances).toHaveLength(0);
  });
  it("a call link with no token anywhere shows the expired screen and never connects", () => {
    window.history.replaceState(null, "", `/seance/${SID}`);
    show();
    expect(screen.getByRole("heading", { level: 1, name: "This link no longer works" })).toBeDefined();
    expect(FakeWebSocket.instances).toHaveLength(0);
  });
  it("a call link connects and removes the token from the address bar", () => {
    window.history.replaceState(null, "", `/seance/${SID}#t=v2.g.fake.token`);
    show();
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(window.location.hash).toBe("");
  });
  it("/seance is standby", () => {
    window.history.replaceState(null, "", "/seance");
    show();
    expect(screen.getByRole("heading", { level: 1, name: "Waiting for a call" })).toBeDefined();
    expect(FakeWebSocket.instances).toHaveLength(0);
  });
  it("a first visit follows the browser's language; a stored choice is kept", () => {
    vi.spyOn(window.navigator, "languages", "get").mockReturnValue(["hi-IN"]);
    window.history.replaceState(null, "", "/seance");
    show();
    expect(JSON.parse(window.localStorage.getItem(SETTINGS_KEY) ?? "{}")).toMatchObject({ lang: "hi" });
    cleanup();
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ consent: null, lang: "ta", forParent: false, calm: false, sound: "full" }));
    show();
    expect(JSON.parse(window.localStorage.getItem(SETTINGS_KEY) ?? "{}")).toMatchObject({ lang: "ta" });
  });
});
