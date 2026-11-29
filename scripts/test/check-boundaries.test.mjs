// ops-hardening 4.1 (R6.1, R6.2, R7.4): check-boundaries on fixture folders.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { checkBoundaries } from "../lib/check-boundaries.mjs";

const made = [];
afterEach(() => {
  while (made.length > 0) rmSync(made.pop(), { recursive: true, force: true });
});
function tree(files) {
  const root = mkdtempSync(join(tmpdir(), "boundaries-"));
  made.push(root);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text);
  }
  return root;
}
const run = (files, allow = []) => checkBoundaries(tree(files), allow);
const whats = (r) => r.findings.map((f) => `${f.rule}:${f.what}@${f.function}`);

describe("unparsed reads are flagged (R6.2)", () => {
  test.each([
    ["an unparsed c.req.json()", "export async function h(c) { const body = await c.req.json(); return body.a; }", "boundary:.json()@h"],
    ["an unparsed JSON.parse", "export function f(t: string) { const x = JSON.parse(t); return x.a; }", "boundary:JSON.parse@f"],
    ["an unparsed getItem", "export function load() { const v = localStorage.getItem('k'); return v; }", "boundary:getItem@load"],
    ["an unparsed req.query", "export function q(c) { return c.req.query('role'); }", "boundary:req.query@q"],
    ["an unparsed req.param", "export function p(c) { return c.req.param('id'); }", "boundary:req.param@p"],
    ["an unparsed req.header", "export function hd(c) { return c.req.header('x'); }", "boundary:req.header@hd"],
    ["an unparsed message data", "export function onMessage(event) { return event.data; }", "boundary:message data@onMessage"],
    ["a fetch response .json()", "export async function g(res) { return await res.json(); }", "boundary:.json()@g"],
  ])("%s", (_name, code, expected) => {
    const r = run({ "apps/worker/src/a.ts": code });
    expect(whats(r)).toEqual([expected]);
    expect(r.errors.length).toBe(1);
  });
});

describe("parsed reads pass", () => {
  test.each([
    ["safeParse of the variable", "export async function h(c) { const body = await c.req.json(); return S.safeParse(body); }"],
    ["parse of the call itself", "export async function h(c) { return S.parse(await c.req.json()); }"],
    ["JSON.parse inside parse", "export function f(t) { return S.parse(JSON.parse(t)); }"],
    ["an assignment in try, parsed after", "export function f(t) { let json; try { json = JSON.parse(t); } catch { json = null; } return S.safeParse(json); }"],
    ["json().catch then parse", "export async function f(res) { const raw = await res.json().catch(() => null); return S.safeParse(raw); }"],
    ["a cast between", "export async function h(c) { const body = (await c.req.json()) as unknown; return S.parse(body); }"],
    ["parseAsync", "export async function h(c) { const b = await c.req.json(); return S.parseAsync(b); }"],
    ["a local parseX helper", "export async function f(res) { return parseManifest(await res.json()); }"],
    ["a conditional between the read and the parse", "export function f(t) { let j; try { j = t.length > 9 ? null : JSON.parse(t); } catch { j = null; } return S.safeParse(j); }"],
    ["a response with a body argument is not a read", "export function r() { return Response.json({ ok: true }); }"],
    ["c.json(x) is not a read", "export function r(c) { return c.json({ ok: true }); }"],
  ])("%s", (_name, code) => {
    expect(run({ "apps/worker/src/a.ts": code }).errors).toEqual([]);
  });

  test("a parse in a different function does not count", () => {
    const r = run({ "apps/worker/src/a.ts": "export function a(t) { return JSON.parse(t); }\nexport function b(x) { return S.parse(x); }" });
    expect(whats(r)).toEqual(["boundary:JSON.parse@a"]);
  });
});

describe("the allowlist", () => {
  const files = { "apps/worker/src/a.ts": "export function f(t) { return JSON.parse(t); }" };
  test("an entry with a reason silences its finding", () => {
    const r = run(files, [{ file: "apps/worker/src/a.ts", function: "f", rule: "boundary", reason: "the text is a fixed string" }]);
    expect(r.errors).toEqual([]);
    expect(r.allowed).toBe(1);
  });
  test("an entry with no reason is itself an error", () => {
    const r = run(files, [{ file: "apps/worker/src/a.ts", function: "f", rule: "boundary", reason: "" }]);
    expect(r.errors.join("\n")).toContain("reason");
  });
  test("an entry for another function does not silence it, and is reported as stale", () => {
    const r = run(files, [{ file: "apps/worker/src/a.ts", function: "g", rule: "boundary", reason: "x".repeat(10) }]);
    expect(r.errors.length).toBe(1);
    expect(r.stale).toHaveLength(1);
  });
});

describe("console calls outside log.ts (R7.4)", () => {
  test("are flagged in the Worker", () => {
    const r = run({ "apps/worker/src/a.ts": "export function f() { console.error('x'); }" });
    expect(whats(r)).toEqual(["console:console.error@f"]);
  });
  test("a console method passed as a value is flagged too", () => {
    const r = run({ "apps/worker/src/a.ts": "export const sink = (o) => o.log ?? console.warn;" });
    expect(r.findings.map((f) => f.rule)).toEqual(["console"]);
  });
  test("log.ts may use console", () => {
    expect(run({ "apps/worker/src/log.ts": "export function w(l) { console.error(l); }" }).errors).toEqual([]);
  });
  test("the web app may use console", () => {
    expect(run({ "apps/web/src/a.ts": "export function f() { console.error('x'); }" }).errors).toEqual([]);
  });
});

describe("which files are read", () => {
  test("skips tests, declarations, generated files and folders outside apps/*/src", () => {
    const code = "export function f(t) { return JSON.parse(t); }";
    const r = run({
      "apps/worker/src/a.test.ts": code, "apps/worker/src/a.d.ts": code, "apps/worker/src/prompts.generated.ts": code,
      "apps/worker/test/b.ts": code, "packages/engine/src/c.ts": code, "apps/web/src/d.test.tsx": code,
    });
    expect(r.findings).toEqual([]);
  });
  test("reads .tsx files", () => {
    expect(run({ "apps/web/src/x.tsx": "export function f(t) { return JSON.parse(t); }" }).findings).toHaveLength(1);
  });
  test("names an anonymous handler after its nearest named function", () => {
    const r = run({ "apps/worker/src/a.ts": "export function routes(app) { app.get('/x', async (c) => { return await c.req.json(); }); }" });
    expect(whats(r)).toEqual(["boundary:.json()@routes"]);
  });
  test("a file that does not parse is an error, not a silent pass", () => {
    expect(run({ "apps/worker/src/a.ts": "export function (((" }).errors.join("\n")).toContain("a.ts");
  });
});
