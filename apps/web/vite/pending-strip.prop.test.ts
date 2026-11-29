// P52 · R9.1: no pending value survives the production strip; reviewed values are kept unchanged.
import * as fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pendingStrip, stripPending } from "./pending-strip.ts";
const keys = fc.constantFrom("a.b", "a.c", "d.e", "f", "g.h.i");
const maps = fc.dictionary(keys, fc.string({ minLength: 1 }));
const pendingSets = fc.array(fc.tuple(fc.constantFrom("hi", "ta", "en"), keys).map(([l, k]) => `${l}.${k}`)).map((a) => new Set(a));
describe("P52 · R9.1 stripPending", () => {
  it("keeps exactly the entries that are not pending for that language, unchanged", () => {
    fc.assert(
      fc.property(maps, pendingSets, fc.constantFrom("hi", "ta"), (map, pending, lang) => {
        const out = stripPending(map, lang, pending);
        for (const [key, value] of Object.entries(map)) {
          if (pending.has(`${lang}.${key}`)) expect(out).not.toHaveProperty(key);
          else expect(out[key]).toBe(value);
        }
        expect(Object.keys(out).every((key) => key in map)).toBe(true);
      }),
      { numRuns: 300 },
    );
  });
  it("does not mutate its input", () => {
    const map = { a: "x", b: "y" };
    stripPending(map, "hi", new Set(["hi.a"]));
    expect(map).toEqual({ a: "x", b: "y" });
  });
});
describe("pendingStrip plugin (R9.1)", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("runs in build only", () => {
    expect(pendingStrip().apply).toBe("build");
  });
  it("does nothing when VITE_SHOW_PENDING is true", () => {
    vi.stubEnv("VITE_SHOW_PENDING", "true");
    const plugin = pendingStrip();
    expect(typeof plugin.transform === "function" ? "has" : "none").toBe("has");
    const run = plugin.transform as (code: string, id: string) => unknown;
    expect(run.call({}, '{"a":"x"}', "/x/locales/hi.json")).toBeNull();
  });
  it("leaves en.json and other files alone", () => {
    const run = pendingStrip().transform as (code: string, id: string) => unknown;
    expect(run.call({}, '{"a":"x"}', "/x/locales/en.json")).toBeNull();
    expect(run.call({}, "export {}", "/x/src/App.tsx")).toBeNull();
  });
});
