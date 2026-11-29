// ops-hardening 6.1 (R9.1-R9.5): the daily monitor against a fake server.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { AnalyzeResponseSchema, HealthResponseSchema } from "../../packages/engine/src/index.ts";
import { runMonitor } from "../lib/monitor.mjs";

const BASE = "https://keen.example.test";
const CSP = readFileSync(resolve(import.meta.dirname, "../../apps/web/public/_headers"), "utf8").match(/Content-Security-Policy: (.+)/)[1].trim();
const TOKEN = "STATION_TOKEN_VALUE_123";
const LINK = "https://keen.example.test/seance/Sess_0123456789a#t=GUARDIAN_TOKEN_VALUE_456";
const WINDOW = JSON.parse(readFileSync(resolve(import.meta.dirname, "../monitor/window.en.json"), "utf8"));
const health = { ok: true, service: "keen", version: "0.0.0", providers: { groq: { configured: true, model: "m" }, workersAi: { configured: true, model: "m" } } };
const analyzeOk = (over = {}) => ({ ok: true, signals: [], provider: "groq", model: "m", latencyMs: 321, degraded: false, ...over });

function server(over = {}) {
  const calls = [];
  const routes = {
    "GET /api/health": () => ({ status: 200, json: health }),
    "GET /": () => ({ status: 200, headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": CSP }, text: "<html></html>" }),
    "POST /api/sessions": () => ({ status: 200, json: { ok: true, mode: "demo", sessionId: "Sess_0123456789a", expiresAt: 1, stationToken: TOKEN, demoGuardianUrl: LINK } }),
    "POST /api/analyze": () => ({ status: 200, json: analyzeOk() }),
    ...over,
  };
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    const key = `${init.method ?? "GET"} ${u.pathname}`;
    calls.push({ key, init });
    const r = (routes[key] ?? (() => ({ status: 404, json: { ok: false } })))(init, calls);
    return {
      status: r.status,
      headers: { get: (n) => (r.headers ?? {})[n.toLowerCase()] ?? null },
      json: async () => { if (r.json === undefined) throw new SyntaxError("no json"); return r.json; },
      text: async () => r.text ?? JSON.stringify(r.json ?? ""),
    };
  };
  return { fetch, calls };
}
function rig(over = {}, extra = {}) {
  const s = server(over);
  const out = [];
  const summary = [];
  const deps = {
    fetch: s.fetch, out: (l) => out.push(l), err: (l) => out.push(l), summary: (t) => summary.push(t),
    schemas: { HealthResponseSchema, AnalyzeResponseSchema }, window: WINDOW, expectedCsp: CSP, actions: true, now: () => 0, ...extra,
  };
  return { ...s, deps, out, summary, text: () => out.filter((l) => !l.startsWith("::add-mask::")).join("\n"), summaryText: () => summary.join("\n") };
}

describe("a healthy site", () => {
  test("passes all steps and makes 1 health, 1 page, 1 session and 3 analyze calls", async () => {
    const r = rig();
    expect(await runMonitor(["--base", BASE], r.deps)).toBe(0);
    expect(r.calls.map((c) => c.key)).toEqual(["GET /api/health", "GET /", "POST /api/sessions", "POST /api/analyze", "POST /api/analyze", "POST /api/analyze"]);
  });

  test("sends windows of 1, 2 and 3 lines from the fixture with the station token", async () => {
    const r = rig();
    await runMonitor(["--base", BASE], r.deps);
    const sent = r.calls.filter((c) => c.key === "POST /api/analyze");
    expect(sent.map((c) => JSON.parse(c.init.body).window.length)).toEqual([1, 2, 3]);
    expect(JSON.parse(sent[2].init.body).window.map((u) => u.text)).toEqual(WINDOW.window.map((u) => u.text));
    for (const c of sent) expect(c.init.headers.authorization).toBe(`Bearer ${TOKEN}`);
  });

  test("the fixture is synthetic: it names no corpus file and no real number", () => {
    expect(JSON.stringify(WINDOW)).not.toMatch(/\d{6,}/);
    expect(WINDOW.window).toHaveLength(3);
  });
});

describe("secrets in the output (R9.3)", () => {
  test("masks the tokens with ::add-mask:: before any later line, and never prints them otherwise", async () => {
    const r = rig();
    await runMonitor(["--base", BASE], r.deps);
    const lines = r.out;
    const masks = lines.map((l, i) => [l, i]).filter(([l]) => l.startsWith("::add-mask::"));
    expect(masks.map(([l]) => l.slice("::add-mask::".length)).sort()).toEqual(["GUARDIAN_TOKEN_VALUE_456", LINK, TOKEN].sort());
    const lastMask = Math.max(...masks.map(([, i]) => i));
    const sessionStep = lines.findIndex((l) => l.includes("session") && !l.startsWith("::"));
    expect(lastMask).toBeLessThan(sessionStep === -1 ? Infinity : sessionStep + 1);
    const rest = lines.filter((l) => !l.startsWith("::add-mask::")).join("\n") + r.summaryText();
    for (const secret of [TOKEN, LINK, "GUARDIAN_TOKEN_VALUE_456"]) expect(rest).not.toContain(secret);
  });

  test("outside GitHub Actions it prints no mask line and still no token", async () => {
    const r = rig({}, { actions: false });
    await runMonitor(["--base", BASE], r.deps);
    expect(r.out.join("\n")).not.toContain("::add-mask::");
    expect(r.text()).not.toContain(TOKEN);
  });

  test("the summary has statuses, providers and latencies but no window text", async () => {
    const r = rig();
    await runMonitor(["--base", BASE], r.deps);
    const text = r.summaryText();
    expect(text).toContain("groq");
    expect(text).toContain("321");
    for (const u of WINDOW.window) expect(text + r.text()).not.toContain(u.text);
  });
});

describe("failures fail the run, and name only the step and the status (R9.4)", () => {
  test.each([
    ["health 500", { "GET /api/health": () => ({ status: 500, json: { ok: false } }) }, "health"],
    ["health with the wrong shape", { "GET /api/health": () => ({ status: 200, json: { ok: true } }) }, "health"],
    ["the page is not html", { "GET /": () => ({ status: 200, headers: { "content-type": "application/json", "content-security-policy": CSP }, text: "{}" }) }, "page"],
    ["the page has a different CSP", { "GET /": () => ({ status: 200, headers: { "content-type": "text/html", "content-security-policy": "default-src *" }, text: "x" }) }, "page"],
    ["the page has no CSP", { "GET /": () => ({ status: 200, headers: { "content-type": "text/html" }, text: "x" }) }, "page"],
    ["session 429", { "POST /api/sessions": () => ({ status: 429, json: { ok: false } }) }, "session"],
    ["session without a token", { "POST /api/sessions": () => ({ status: 200, json: { ok: true, mode: "demo" } }) }, "session"],
    ["analyze 500", { "POST /api/analyze": () => ({ status: 500, json: { ok: false } }) }, "analyze"],
    ["analyze with a broken shape", { "POST /api/analyze": () => ({ status: 200, json: { ok: true, provider: "groq" } }) }, "analyze"],
    ["analyze 429", { "POST /api/analyze": () => ({ status: 429, json: { ok: false } }) }, "analyze"],
  ])("%s", async (_name, over, step) => {
    const r = rig(over);
    expect(await runMonitor(["--base", BASE], r.deps)).toBe(1);
    expect(r.text().toLowerCase()).toContain(step);
    expect(r.text()).not.toContain(TOKEN);
  });

  test("a failed session skips the analyze steps instead of calling them without a token", async () => {
    const r = rig({ "POST /api/sessions": () => ({ status: 500, json: { ok: false } }) });
    await runMonitor(["--base", BASE], r.deps);
    expect(r.calls.filter((c) => c.key === "POST /api/analyze")).toHaveLength(0);
    expect(r.summaryText().toLowerCase()).toContain("skipped");
  });

  test("a network error prints its name only", async () => {
    const r = rig();
    r.deps.fetch = async () => { throw new TypeError(`fetch failed for ${BASE} ${TOKEN}`); };
    expect(await runMonitor(["--base", BASE], r.deps)).toBe(1);
    expect(r.text()).toContain("TypeError");
    expect(r.text()).not.toContain(TOKEN);
  });

  test("a non-JSON answer fails the step without crashing", async () => {
    const r = rig({ "GET /api/health": () => ({ status: 200, text: "<html>" }) });
    expect(await runMonitor(["--base", BASE], r.deps)).toBe(1);
  });
});

describe("a degraded answer passes and is reported (R9.4)", () => {
  test("exit 0, with the word degraded in the summary", async () => {
    const r = rig({ "POST /api/analyze": () => ({ status: 200, json: analyzeOk({ provider: "lexicon", model: "none", degraded: true, latencyMs: 4 }) }) });
    expect(await runMonitor(["--base", BASE], r.deps)).toBe(0);
    expect(r.summaryText().toLowerCase()).toContain("degraded");
    expect(r.summaryText()).toContain("lexicon");
  });
});

describe("arguments", () => {
  test("needs --base", async () => {
    const r = rig();
    expect(await runMonitor([], r.deps)).toBe(2);
    expect(r.calls).toHaveLength(0);
  });
  test("refuses a base that is not an http(s) URL", async () => {
    const r = rig();
    expect(await runMonitor(["--base", "file:///etc/passwd"], r.deps)).toBe(2);
    expect(await runMonitor(["--base", "nonsense"], r.deps)).toBe(2);
    expect(r.calls).toHaveLength(0);
  });
});
