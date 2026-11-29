// calm-accessibility 2.2 · R9.2: check-dist-pending fails when a pending value is in the build, and prints only the key.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { checkDistPending } from "../lib/check-dist-pending.mjs";
const made = [];
afterEach(() => {
  while (made.length > 0) rmSync(made.pop(), { recursive: true, force: true });
});
const HI = { "a.title": "सुरक्षित रहें", "a.short": "ठीक", "b.reviewed": "जाँच हो चुकी पंक्ति" };
function repo({ dist = {}, hi = HI, pending = ["hi.a.title", "hi.a.short"], engine = null } = {}) {
  const root = mkdtempSync(join(tmpdir(), "dist-pending-"));
  made.push(root);
  const put = (rel, text) => {
    const path = join(root, rel);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  put("apps/web/src/locales/en.json", JSON.stringify({ "a.title": "Stay safe", "a.short": "OK", "b.reviewed": "Checked line" }));
  put("apps/web/src/locales/hi.json", JSON.stringify(hi));
  put("apps/web/src/locales/ta.json", JSON.stringify({ "a.title": "பாதுகாப்பாக இருங்கள்", "a.short": "சரி", "b.reviewed": "சரிபார்த்த வரி" }));
  put("apps/web/src/locales/pending.json", JSON.stringify([...pending, "ta.a.title"]));
  if (engine) for (const [name, text] of Object.entries(engine)) put(`packages/engine/locales/${name}`, text);
  for (const [name, text] of Object.entries(dist)) put(`apps/web/dist/${name}`, text);
  return root;
}
const text = (r) => r.errors.join("\n");
describe("check-dist-pending", () => {
  test("passes on a dist with no pending value, keeping reviewed ones", () => {
    const root = repo({ dist: { "assets/a.js": `export default {"b.reviewed":"${HI["b.reviewed"]}"}` } });
    expect(checkDistPending(root).errors).toEqual([]);
  });
  test("fails on a fixture dist holding a pending value, naming the key and never the value", () => {
    const root = repo({ dist: { "assets/a.js": `var x="${HI["a.title"]}";` } });
    const out = text(checkDistPending(root));
    expect(out).toContain("hi.a.title");
    expect(out).toContain("assets/a.js");
    expect(out).not.toContain(HI["a.title"]);
  });
  test("finds a Tamil pending value too", () => {
    const root = repo({ dist: { "index.html": "<p>பாதுகாப்பாக இருங்கள்</p>" } });
    expect(text(checkDistPending(root))).toContain("ta.a.title");
  });
  test("finds a value written with \\uXXXX escapes, as a minifier may emit it", () => {
    const escaped = [...HI["a.title"]].map((c) => (c.codePointAt(0) > 126 ? `\\u${c.codePointAt(0).toString(16).padStart(4, "0")}` : c)).join("");
    const root = repo({ dist: { "assets/a.js": `var x="${escaped}";` } });
    expect(text(checkDistPending(root))).toContain("hi.a.title");
  });
  test("ignores a pending value shorter than 4 characters (it could occur by chance)", () => {
    const root = repo({ dist: { "assets/a.js": `var x="${HI["a.short"]}";` } });
    expect(checkDistPending(root).errors).toEqual([]);
  });
  test("also reads the engine locale set when it exists", () => {
    const root = repo({
      engine: {
        "hi.json": JSON.stringify({ "e.line": "इंजन की पंक्ति" }), "ta.json": JSON.stringify({}), "en.json": JSON.stringify({ "e.line": "Engine line" }),
        "pending.json": JSON.stringify(["hi.e.line"]),
      },
      dist: { "assets/a.js": 'var x="इंजन की पंक्ति";' },
    });
    expect(text(checkDistPending(root))).toContain("hi.e.line");
  });
  test("fails clearly when there is no dist to check", () => {
    const root = repo();
    expect(text(checkDistPending(root))).toContain("apps/web/dist");
  });
  test("ignores a pending value that equals the English one, such as a brand name", () => {
    const root = repo({ hi: { ...HI, "a.title": "Stay safe" }, dist: { "assets/a.js": 'var x="Stay safe";' } });
    expect(checkDistPending(root).errors).toEqual([]);
  });
  test("pnpm deploy and CI run it right after the build (R9.2)", () => {
    const root = resolve(import.meta.dirname, "../..");
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(pkg.scripts.deploy).toContain("pnpm build && pnpm check-dist-pending");
    expect(pkg.scripts["check-dist-pending"]).toBe("node scripts/check-dist-pending.mjs");
    const ci = readFileSync(join(root, ".github/workflows/ci.yml"), "utf8");
    expect(ci.indexOf("pnpm build")).toBeLessThan(ci.indexOf("pnpm check-dist-pending"));
  });
});
