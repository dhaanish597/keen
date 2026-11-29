// ops-hardening 4.3 (R4.4): the local limit smoke refuses any base URL that is not local, so the
// owner's daily sessions on production are never spent.
import { describe, expect, test } from "vitest";
import { SESSION_LIMIT, isLocalBase, runSmokeLimits } from "../lib/smoke-limits.mjs";

function rig({ limit = SESSION_LIMIT, preUsed = 0, error = "Too many tries for now. Please wait a little and try again." } = {}) {
  const calls = [];
  const lines = [];
  let used = preUsed;
  const fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    if (used >= limit) return { status: 429, json: async () => ({ ok: false, error }) };
    used += 1;
    return { status: 200, json: async () => ({ ok: true, mode: "demo", stationToken: "SECRET_TOKEN", demoGuardianUrl: "http://x/#t=SECRET_LINK" }) };
  };
  return { calls, lines, deps: { fetch, out: (l) => lines.push(l), err: (l) => lines.push(l) }, text: () => lines.join("\n") };
}

describe("isLocalBase", () => {
  test.each(["http://localhost:8787", "http://127.0.0.1:8787", "http://localhost", "http://[::1]:8787"])("%s is local", (url) => {
    expect(isLocalBase(url)).toBe(true);
  });
  test.each([
    "https://keen.keen-operator.workers.dev", "http://keen.keen-operator.workers.dev", "https://localhost:8787",
    "http://localhost.evil.example", "http://127.0.0.1.evil.example", "http://evil.example@localhost:8787.evil.example",
    "http://localhost@evil.example", "http://0.0.0.0:8787", "http://192.168.1.5:8787", "not a url", "", "file:///etc/passwd", "ftp://localhost",
  ])("%s is refused", (url) => {
    expect(isLocalBase(url)).toBe(false);
  });
});

describe("runSmokeLimits", () => {
  test("refuses a non-local base before any request", async () => {
    const r = rig();
    const code = await runSmokeLimits(["--base", "https://keen.keen-operator.workers.dev"], r.deps);
    expect(code).toBe(2);
    expect(r.calls).toHaveLength(0);
    expect(r.text()).toContain("local");
  });

  test("a base given without a value, or twice, is refused", async () => {
    const r = rig();
    expect(await runSmokeLimits(["--base"], r.deps)).toBe(2);
    expect(await runSmokeLimits(["--nope"], r.deps)).toBe(2);
    expect(r.calls).toHaveLength(0);
  });

  test("the default base is the local wrangler dev address", async () => {
    const r = rig();
    await runSmokeLimits([], r.deps);
    expect(r.calls[0].url).toBe("http://localhost:8787/api/sessions");
  });

  test("admits exactly 20 sessions and sees the 21st refused", async () => {
    const r = rig();
    const code = await runSmokeLimits(["--base", "http://localhost:8787"], r.deps);
    expect(code).toBe(0);
    expect(r.calls).toHaveLength(21);
    for (const c of r.calls) {
      expect(c.init.method).toBe("POST");
      expect(JSON.parse(c.init.body)).toEqual({ mode: "demo", lang: "en" });
    }
    expect(r.text()).toContain("20 admitted");
    expect(r.text()).toContain("21st");
  });

  test("never prints tokens or links", async () => {
    const r = rig();
    await runSmokeLimits([], r.deps);
    expect(r.text()).not.toContain("SECRET");
  });

  test("fails when a session is refused early (the local counters are already used)", async () => {
    const r = rig({ preUsed: 5 });
    expect(await runSmokeLimits([], r.deps)).toBe(1);
    expect(r.text()).toContain("15");
    expect(r.text().toLowerCase()).toContain("fresh");
  });

  test("fails when the 21st is not refused", async () => {
    const r = rig({ limit: 100 });
    expect(await runSmokeLimits([], r.deps)).toBe(1);
    expect(r.text()).toContain("21st");
  });

  test("fails when the 429 is not the calm sentence", async () => {
    const r = rig({ error: "boom" });
    expect(await runSmokeLimits([], r.deps)).toBe(1);
  });

  test("explains a 503 as missing local secrets", async () => {
    const r = rig();
    r.deps.fetch = async () => ({ status: 503, json: async () => ({ ok: false, error: "x" }) });
    expect(await runSmokeLimits([], r.deps)).toBe(1);
    expect(r.text()).toContain("secrets:sync");
  });

  test("a network failure prints the error name only", async () => {
    const r = rig();
    r.deps.fetch = async () => { throw new TypeError("connect ECONNREFUSED 127.0.0.1:8787 SECRET"); };
    expect(await runSmokeLimits([], r.deps)).toBe(1);
    expect(r.text()).toContain("TypeError");
    expect(r.text()).not.toContain("SECRET");
  });
});
