// P51 · R8.2 R8.3 R8.5: the page language and fallback marks are always right.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { createSettingsStore } from "../settings/settings-store.ts";
import { createViewerStore } from "../settings/viewer-store.ts";
import { resolveText } from "./resolve.ts";
import type { Bundle } from "./t.ts";
const LANGS = ["en", "hi", "ta"] as const;
const keys = fc.constantFrom("a.b", "a.c", "d.e", "f");
const map = fc.dictionary(keys, fc.string({ minLength: 1, maxLength: 12 }));
const bundles = fc.record({ en: map, hi: map, ta: map }) as fc.Arbitrary<Bundle>;
const pendingSets = fc.array(fc.tuple(fc.constantFrom("hi", "ta"), keys).map(([l, k]) => `${l}.${k}`)).map((a) => new Set(a));
const langs = fc.constantFrom(...LANGS);
describe("P51 · R8.2 R8.3 resolveText", () => {
  it("returns the chosen language's value when it exists and is not hidden, otherwise English marked lang en", () => {
    fc.assert(
      fc.property(bundles, pendingSets, langs, keys, fc.boolean(), (bundle, pending, lang, key, showPending) => {
        const got = resolveText(bundle, pending, lang, key, showPending);
        const hidden = lang !== "en" && !showPending && pending.has(`${lang}.${key}`);
        const own = bundle[lang][key];
        if (lang === "en" || (own !== undefined && !hidden)) {
          expect(got).toEqual({ text: own ?? key, lang: own === undefined ? "en" : lang });
        } else {
          expect(got).toEqual({ text: bundle.en[key] ?? key, lang: "en" });
        }
      }),
      { numRuns: 300 },
    );
  });
  it("never returns a hidden pending value, and says English when a key is nowhere", () => {
    fc.assert(
      fc.property(bundles, langs, keys, (bundle, lang, key) => {
        const pending = new Set([`hi.${key}`, `ta.${key}`]);
        const got = resolveText(bundle, pending, lang, key, false);
        if (lang !== "en") expect(got.lang).toBe("en");
        if (bundle.en[key] === undefined && lang !== "en") expect(got).toEqual({ text: key, lang: "en" });
      }),
      { numRuns: 200 },
    );
  });
});
class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length(): number { return this.data.size; }
  clear(): void { this.data.clear(); }
  getItem(key: string): string | null { return this.data.get(key) ?? null; }
  key(i: number): string | null { return [...this.data.keys()][i] ?? null; }
  removeItem(key: string): void { this.data.delete(key); }
  setItem(key: string, value: string): void { this.data.set(key, value); }
}
const BOOT = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/.exec(readFileSync(resolve(import.meta.dirname, "../../index.html"), "utf8"))?.[1] ?? "";
type Op = Readonly<{ scope: "station" | "viewer"; lang: (typeof LANGS)[number] }> | "reload";
describe("P51 · R8.2 R8.5 language choices persist per scope", () => {
  afterEach(() => { document.documentElement.lang = "en"; window.history.replaceState(null, "", "/"); });
  it("after any sequence of choices and reloads, <html lang> is the last choice in the scope in use and the other scope is unchanged", () => {
    const op = fc.oneof(fc.record({ scope: fc.constantFrom("station", "viewer"), lang: langs }), fc.constant("reload" as const));
    fc.assert(
      fc.property(fc.array(op, { maxLength: 12 }), fc.constantFrom("station", "viewer"), (ops: Op[], active) => {
        const storage = new MemoryStorage();
        const model = { station: "en", viewer: "en" } as Record<"station" | "viewer", string>;
        let station = createSettingsStore(storage);
        let viewer = createViewerStore(storage);
        for (const step of ops) {
          if (step === "reload") {
            station = createSettingsStore(storage);
            viewer = createViewerStore(storage);
          } else {
            (step.scope === "station" ? station : viewer).update({ lang: step.lang });
            model[step.scope] = step.lang;
          }
          expect(station.get().lang).toBe(model.station);
          expect(viewer.get().lang).toBe(model.viewer);
        }
        // A fresh page load: the boot script reads the same storage the stores wrote.
        window.history.replaceState(null, "", active === "viewer" ? "/graveyard" : "/");
        document.documentElement.lang = "en";
        const real = Object.getOwnPropertyDescriptor(window, "localStorage");
        Object.defineProperty(window, "localStorage", { configurable: true, value: storage });
        try { window.eval(BOOT); } finally { if (real) Object.defineProperty(window, "localStorage", real); }
        expect(document.documentElement.lang).toBe(model[active]);
      }),
      { numRuns: 120 },
    );
  });
});
