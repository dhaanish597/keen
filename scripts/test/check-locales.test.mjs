// P21 and the pending rule (live-station 1.2, requirement 10): locale sets have identical keys and
// placeholders in en, hi and ta; pending strings never ship in a demo build.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { checkLocales, placeholdersOf } from "./../lib/locales.mjs";

const made = [];
afterEach(() => {
  while (made.length > 0) rmSync(made.pop(), { recursive: true, force: true });
});

function repo({ web, engine, webPending, enginePending } = {}) {
  const root = mkdtempSync(join(tmpdir(), "locales-"));
  made.push(root);
  const write = (dir, sets, pending) => {
    mkdirSync(join(root, dir), { recursive: true });
    for (const [lang, map] of Object.entries(sets)) {
      writeFileSync(join(root, dir, `${lang}.json`), typeof map === "string" ? map : JSON.stringify(map));
    }
    if (pending !== undefined) {
      writeFileSync(join(root, dir, "pending.json"), typeof pending === "string" ? pending : JSON.stringify(pending));
    }
  };
  if (web) write("apps/web/src/locales", web, webPending);
  if (engine) write("packages/engine/locales", engine, enginePending);
  return root;
}
const good = (extra = {}) => ({
  en: { "a.one": "One {name}", "a.two": "Two", ...extra.en },
  hi: { "a.one": "एक {name}", "a.two": "दो", ...extra.hi },
  ta: { "a.one": "ஒன்று {name}", "a.two": "இரண்டு", ...extra.ta },
});
const messages = (result) => result.errors.join("\n");

describe("placeholdersOf", () => {
  test("lists distinct sorted names", () => {
    expect(placeholdersOf("{b} {a} {b} x")).toEqual(["a", "b"]);
  });
});

describe("P21 parity", () => {
  test("a clean web set passes, and the engine set is optional", () => {
    expect(checkLocales(repo({ web: good() })).errors).toEqual([]);
  });
  test("checks the engine set too when the folder exists", () => {
    const root = repo({ web: good(), engine: good({ ta: { "a.two": undefined } }) });
    expect(messages(checkLocales(root))).toMatch(/packages\/engine\/locales.*ta.*a\.two/s);
  });
  test("fails when a key is missing in a language", () => {
    const web = good();
    delete web.hi["a.two"];
    expect(messages(checkLocales(repo({ web })))).toMatch(/hi\.json.*missing.*a\.two/s);
  });
  test("fails when a language has an extra key", () => {
    const web = good({ ta: { "a.extra": "x" } });
    expect(messages(checkLocales(repo({ web })))).toMatch(/ta\.json.*a\.extra/s);
  });
  test("fails on a placeholder mismatch", () => {
    const web = good({ hi: { "a.one": "एक {nam}" } });
    expect(messages(checkLocales(repo({ web })))).toMatch(/hi\.json.*a\.one.*placeholder/s);
  });
  test("fails on a missing file, invalid JSON, a non-string value and an empty string", () => {
    const web = good();
    delete web.ta;
    expect(messages(checkLocales(repo({ web })))).toMatch(/ta\.json.*missing/s);
    expect(messages(checkLocales(repo({ web: { ...good(), hi: "{oops" } })))).toMatch(/hi\.json.*not valid JSON/s);
    expect(messages(checkLocales(repo({ web: good({ hi: { "a.two": 4 } }) })))).toMatch(/hi\.json.*a\.two.*string/s);
    expect(messages(checkLocales(repo({ web: good({ en: { "a.two": " " } }) })))).toMatch(/en\.json.*a\.two.*empty/s);
  });
  test("fails on a key that has the wrong shape", () => {
    expect(messages(checkLocales(repo({ web: good({ en: { "bad key": "x" }, hi: { "bad key": "x" }, ta: { "bad key": "x" } }) })))).toMatch(
      /bad key/,
    );
  });
  test("fails when both sets define the same key", () => {
    const root = repo({ web: good(), engine: good() });
    expect(messages(checkLocales(root))).toMatch(/defined in both/);
  });
  test("fails when the web locale folder is missing", () => {
    expect(messages(checkLocales(repo({})))).toMatch(/apps\/web\/src\/locales/);
  });
  test("random single-key damage is always caught", () => {
    let seed = 20261129;
    const next = (n) => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed % n;
    };
    for (let run = 0; run < 200; run += 1) {
      const keys = Array.from({ length: 1 + next(6) }, (_, i) => `k.${i}`);
      const build = (lang) => Object.fromEntries(keys.map((k) => [k, `${lang} {p} ${k}`]));
      const web = { en: build("en"), hi: build("hi"), ta: build("ta") };
      expect(checkLocales(repo({ web })).errors).toEqual([]);
      const victim = ["hi", "ta"][next(2)];
      const key = keys[next(keys.length)];
      web[victim][key] = next(2) === 0 ? undefined : `${victim} {other}`;
      expect(checkLocales(repo({ web })).errors.length).toBeGreaterThan(0);
    }
  });
});

describe("pending list", () => {
  test("accepts entries for existing hi and ta keys", () => {
    const root = repo({ web: good(), webPending: ["hi.a.one", "ta.a.two"] });
    expect(checkLocales(root).errors).toEqual([]);
    expect(checkLocales(root).pending).toEqual(["hi.a.one", "ta.a.two"]);
  });
  test("reads the pending list of the engine set too", () => {
    const engine = { en: { "e.k": "x" }, hi: { "e.k": "y" }, ta: { "e.k": "z" } };
    expect(checkLocales(repo({ web: good(), engine, enginePending: ["hi.e.k"] })).pending).toEqual(["hi.e.k"]);
  });
  test("fails on an English entry, a malformed entry, an unknown key and a duplicate", () => {
    expect(messages(checkLocales(repo({ web: good(), webPending: ["en.a.one"] })))).toMatch(/en\.a\.one.*English/s);
    expect(messages(checkLocales(repo({ web: good(), webPending: ["a.one"] })))).toMatch(/a\.one.*<lang>\.<key>/s);
    expect(messages(checkLocales(repo({ web: good(), webPending: ["hi.a.nope"] })))).toMatch(/hi\.a\.nope.*no such key/s);
    expect(messages(checkLocales(repo({ web: good(), webPending: ["hi.a.one", "hi.a.one"] })))).toMatch(/duplicate/);
  });
  test("fails on a pending file that is not an array of strings or not JSON", () => {
    expect(messages(checkLocales(repo({ web: good(), webPending: { a: 1 } })))).toMatch(/pending\.json.*array/s);
    expect(messages(checkLocales(repo({ web: good(), webPending: "{nope" })))).toMatch(/pending\.json.*array/s);
  });
  test("an absent pending file means nothing is pending", () => {
    expect(checkLocales(repo({ web: good() })).pending).toEqual([]);
  });
  test("a demo build fails while any string is pending, and names it", () => {
    const root = repo({ web: good(), webPending: ["hi.a.one"] });
    expect(checkLocales(root, { demo: false }).errors).toEqual([]);
    expect(messages(checkLocales(root, { demo: true }))).toMatch(/demo build.*hi\.a\.one/s);
  });
  test("a demo build passes with an empty pending list", () => {
    expect(checkLocales(repo({ web: good(), webPending: [] }), { demo: true }).errors).toEqual([]);
  });
});
