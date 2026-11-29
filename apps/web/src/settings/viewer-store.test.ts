// calm-accessibility 1.2 · R1.2 R8.5: the viewer scope is its own key, and a change in one scope
// never reaches the other.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SETTINGS_KEY, createSettingsStore } from "./settings-store.ts";
import { VIEWER_KEY, createViewerStore, parseViewer } from "./viewer-store.ts";
import { scopeForPath } from "./scope.ts";
class Events {
  private readonly handlers: ((e: { key: string | null }) => void)[] = [];
  addEventListener(_type: "storage", handler: (e: { key: string | null }) => void): void { this.handlers.push(handler); }
  removeEventListener(): void {}
  fire(key: string | null): void { for (const h of this.handlers) h({ key }); }
}
beforeEach(() => window.localStorage.clear());
describe("parseViewer", () => {
  it("a missing value is night, English, sound Full, and not a reset", () => {
    expect(parseViewer(null)).toEqual({ settings: { lang: "en", calm: false, sound: "full" }, reset: false });
  });
  it.each(["{", "[]", '{"lang":"fr","calm":false,"sound":"full"}', '{"lang":"en","calm":false,"sound":"full","x":1}', '{"lang":"en"}'])(
    "resets %s to the defaults",
    (raw) => {
      expect(parseViewer(raw)).toEqual({ settings: { lang: "en", calm: false, sound: "full" }, reset: true });
    },
  );
  it("reads a valid value", () => {
    expect(parseViewer('{"lang":"ta","calm":true,"sound":"off"}')).toEqual({ settings: { lang: "ta", calm: true, sound: "off" }, reset: false });
  });
});
describe("scopeForPath", () => {
  it.each([["/", "station"], ["/setup", "station"], ["/replay", "station"], ["/spike", "station"],
    ["/seance", "viewer"], ["/seance/abc", "viewer"], ["/graveyard", "viewer"], ["/lab", "viewer"],
    ["/rehearsal", "viewer"], ["/pair", "viewer"], ["/seances", "station"]] as const)("%s is the %s scope", (path, scope) => {
    expect(scopeForPath(path)).toBe(scope);
  });
});
describe("the viewer store", () => {
  it("writes only its own key, and returns full Settings so shared screens keep working", () => {
    const store = createViewerStore(window.localStorage);
    store.update({ lang: "hi", calm: true });
    expect(window.localStorage.getItem(SETTINGS_KEY)).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(VIEWER_KEY) ?? "{}")).toEqual({ lang: "hi", calm: true, sound: "full" });
    expect(store.get()).toMatchObject({ lang: "hi", calm: true, consent: null, forParent: false });
  });
  it("ignores fields that are not viewer settings (consent, forParent)", () => {
    const store = createViewerStore(window.localStorage);
    store.update({ consent: { version: 1, at: "x" }, forParent: true });
    expect(store.get().consent).toBeNull();
    expect(window.localStorage.getItem(VIEWER_KEY)).toBeNull();
  });
  it("a change in the viewer scope leaves the station scope unchanged, and the other way round", () => {
    const station = createSettingsStore(window.localStorage);
    const viewer = createViewerStore(window.localStorage);
    viewer.update({ lang: "ta" });
    expect(station.get().lang).toBe("en");
    station.update({ lang: "hi", calm: true });
    expect(viewer.get()).toMatchObject({ lang: "ta", calm: false });
  });
  it("re-reads on a storage event for its own key only, and tells subscribers", () => {
    const events = new Events();
    const store = createViewerStore(window.localStorage, events);
    const seen = vi.fn();
    store.subscribe(seen);
    window.localStorage.setItem(VIEWER_KEY, '{"lang":"hi","calm":true,"sound":"calm"}');
    events.fire(SETTINGS_KEY);
    expect(seen).not.toHaveBeenCalled();
    events.fire(VIEWER_KEY);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(store.get()).toMatchObject({ lang: "hi", calm: true, sound: "calm" });
  });
  it("keeps working in memory when storage refuses", () => {
    const refusing = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } } as unknown as Storage;
    const store = createViewerStore(refusing);
    store.update({ calm: true });
    expect(store.get().calm).toBe(true);
  });
});
