// calm-accessibility 1.3 · R1.1: the inline boot script sets data-mode and lang before first paint.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { VIEWER_PATH, scopeForPath } from "../settings/scope.ts";
const HTML = readFileSync(resolve(import.meta.dirname, "../../index.html"), "utf8");
const SCRIPTS = [...HTML.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
const BOOT = SCRIPTS[0]?.[1] ?? "";
function run(path: string, stored: Record<string, string>): { mode: string | undefined; lang: string } {
  window.history.replaceState(null, "", path);
  window.localStorage.clear();
  for (const [key, value] of Object.entries(stored)) window.localStorage.setItem(key, value);
  delete document.documentElement.dataset.mode;
  document.documentElement.lang = "en";
  window.eval(BOOT);
  return { mode: document.documentElement.dataset.mode, lang: document.documentElement.lang };
}
afterEach(() => { window.localStorage.clear(); window.history.replaceState(null, "", "/"); });
describe("the boot script in index.html", () => {
  it("exists exactly once as an inline script, and is under 600 bytes", () => {
    expect(SCRIPTS).toHaveLength(1);
    expect(Buffer.byteLength(BOOT, "utf8")).toBeLessThan(600);
  });
  it("reads keen.settings on the station routes", () => {
    expect(run("/", { "keen.settings": '{"lang":"ta","calm":true}', "keen.viewer": '{"lang":"hi","calm":false}' })).toEqual({ mode: "day", lang: "ta" });
    expect(run("/setup", { "keen.settings": '{"lang":"hi","calm":false}' })).toEqual({ mode: "night", lang: "hi" });
    expect(run("/replay", { "keen.settings": '{"lang":"en","calm":true}' })).toEqual({ mode: "day", lang: "en" });
  });
  it("reads keen.viewer on the séance, Graveyard, /lab, Rehearsal and pair routes", () => {
    for (const path of ["/seance/abcdefghijklmnop", "/graveyard", "/lab", "/rehearsal", "/pair"]) {
      expect(run(path, { "keen.settings": '{"lang":"ta","calm":true}', "keen.viewer": '{"lang":"hi","calm":false}' }), path).toEqual({ mode: "night", lang: "hi" });
    }
  });
  it("uses the same scope rule as scopeForPath", () => {
    for (const path of ["/", "/setup", "/replay", "/seance", "/seance/x", "/seances", "/graveyard", "/lab", "/rehearsal", "/pair", "/pairing"]) {
      const viewer = run(path, { "keen.settings": '{"lang":"ta","calm":false}', "keen.viewer": '{"lang":"hi","calm":false}' }).lang === "hi";
      expect(viewer, path).toBe(scopeForPath(path) === "viewer");
    }
    expect(BOOT).toContain(VIEWER_PATH.source);
  });
  it("falls back to night and English on missing, bad or wrong-typed storage, and never throws", () => {
    expect(run("/", {})).toEqual({ mode: "night", lang: "en" });
    expect(run("/", { "keen.settings": "{" })).toEqual({ mode: "night", lang: "en" });
    expect(run("/", { "keen.settings": "null" })).toEqual({ mode: "night", lang: "en" });
    expect(run("/", { "keen.settings": '{"lang":"fr","calm":"yes"}' })).toEqual({ mode: "night", lang: "en" });
  });
  it("survives a storage that throws", () => {
    window.history.replaceState(null, "", "/");
    delete document.documentElement.dataset.mode;
    const original = Object.getOwnPropertyDescriptor(window, "localStorage");
    Object.defineProperty(window, "localStorage", { configurable: true, get: () => { throw new Error("denied"); } });
    try {
      expect(() => window.eval(BOOT)).not.toThrow();
    } finally {
      if (original) Object.defineProperty(window, "localStorage", original);
    }
  });
});
