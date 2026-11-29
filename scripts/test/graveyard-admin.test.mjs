// replay-graveyard 7.3 (R9.3): the owner CLI, with injected fetch, readSecret and output.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { DEFAULT_URL, runGraveyardAdmin } from "../lib/graveyard-admin.mjs";

const TOKEN = "t0k3n-for-tests-0123456789abcdef0123456789abcdef";
const ID = "abcdefghijkl";
const row = (over = {}) => ({
  id: ID, status: "pending", family: "bank_kyc", maxStage: 5, trail: [1, 3, 5],
  explanation: ["explain.signal.payment_demand"], lang: "hi", day: "2026-11-29", source: "replay", approvedDay: null, ...over,
});

function harness(options = {}) {
  const { replies = [] } = options;
  const secret = "secret" in options ? options.secret : TOKEN; // an explicit undefined means no secret
  const calls = [];
  const out = [];
  const err = [];
  const queue = [...replies];
  const fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method ?? "GET", headers: { ...init?.headers } });
    const next = queue.shift() ?? { status: 200, body: { ok: true } };
    if (next.throws) throw new Error(next.throws);
    return new Response(JSON.stringify(next.body), { status: next.status, headers: { "content-type": "application/json" } });
  };
  const run = (args) => runGraveyardAdmin({ args, fetch, readSecret: () => secret, out: (l) => out.push(l), err: (l) => err.push(l) });
  return { run, calls, out, err };
}
const everything = (h) => [...h.out, ...h.err, JSON.stringify(h.calls.map((c) => c.url))].join("\n");

describe("list", () => {
  test("GETs the pending route with the bearer token and prints one line per row", async () => {
    const h = harness({ replies: [{ status: 200, body: { ok: true, tombstones: [row(), row({ id: "mnopqrstuvwx", family: "unknown", trail: [2, 3], maxStage: 3, source: "live" })] } }] });
    expect(await h.run(["list"])).toBe(0);
    expect(h.calls).toEqual([{ url: `${DEFAULT_URL}/api/graveyard/pending`, method: "GET", headers: { authorization: `Bearer ${TOKEN}` } }]);
    expect(h.out.join("\n")).toContain(ID);
    expect(h.out.join("\n")).toMatch(/bank_kyc.*stage 5.*1>3>5.*hi.*replay.*2026-11-29/);
    expect(h.out).toHaveLength(2);
  });
  test("says so when nothing is pending", async () => {
    const h = harness({ replies: [{ status: 200, body: { ok: true, tombstones: [] } }] });
    expect(await h.run(["list"])).toBe(0);
    expect(h.out).toEqual(["No pending tombstones."]);
  });
  test("an unexpected body is reported without printing it", async () => {
    const h = harness({ replies: [{ status: 200, body: { ok: true, tombstones: [{ id: 5, note: "SECRETTEXT" }] } }] });
    expect(await h.run(["list"])).toBe(1);
    expect(everything(h)).not.toContain("SECRETTEXT");
  });
});

describe("approve and reject", () => {
  test.each(["approve", "reject"])("%s POSTs to the id's route and confirms", async (action) => {
    const h = harness({ replies: [{ status: 200, body: { ok: true, id: ID } }] });
    expect(await h.run([action, ID])).toBe(0);
    expect(h.calls).toEqual([{ url: `${DEFAULT_URL}/api/graveyard/${ID}/${action}`, method: "POST", headers: { authorization: `Bearer ${TOKEN}` } }]);
    expect(h.out).toEqual([`${action === "approve" ? "Approved" : "Rejected"} ${ID}.`]);
  });
  test.each([["approve"], ["reject"]])("%s with no id or a bad id exits 2 and calls nothing", async (action) => {
    for (const args of [[action], [action, "short"], [action, "abc/../../x"], [action, `${ID}x`]]) {
      const h = harness();
      expect(await h.run(args)).toBe(2);
      expect(h.calls).toEqual([]);
    }
  });
});

describe("--url and usage", () => {
  test("--url sets the base, trailing slash dropped, and the token goes only in a header", async () => {
    const h = harness({ replies: [{ status: 200, body: { ok: true, tombstones: [] } }] });
    expect(await h.run(["list", "--url", "http://localhost:8787/"])).toBe(0);
    expect(h.calls[0]?.url).toBe("http://localhost:8787/api/graveyard/pending");
    expect(h.calls[0]?.url).not.toContain(TOKEN);
  });
  test("--url may come before the command", async () => {
    const h = harness({ replies: [{ status: 200, body: { ok: true, tombstones: [] } }] });
    expect(await h.run(["--url", "https://example.test", "list"])).toBe(0);
    expect(h.calls[0]?.url).toBe("https://example.test/api/graveyard/pending");
  });
  test.each([
    ["plain http to a real host", "http://keen.example.test"],
    ["a URL with credentials", "https://user:pw@keen.example.test"],
    ["a URL with a query", "https://keen.example.test/?t=1"],
    ["not a URL", "keen"],
    ["a file URL", "file:///etc/passwd"],
  ])("--url refuses %s and sends nothing, so the token cannot leak", async (_name, url) => {
    const h = harness();
    expect(await h.run(["list", "--url", url])).toBe(2);
    expect(h.calls).toEqual([]);
    expect(everything(h)).not.toContain(TOKEN);
  });
  test.each([[[]], [["frobnicate"]], [["list", "extra"]], [["list", "--url"]], [["--help"]]])("usage error for %j exits 2", async (args) => {
    const h = harness();
    expect(await h.run(args)).toBe(2);
    expect(h.err.join("\n")).toContain("Usage");
    expect(h.calls).toEqual([]);
  });
});

describe("the secret", () => {
  test("a missing Keychain entry names it, exits 1 and calls nothing", async () => {
    for (const secret of [null, undefined, ""]) {
      const h = harness({ secret });
      expect(await h.run(["list"])).toBe(1);
      expect(h.err.join("\n")).toContain("keen.GRAVEYARD_ADMIN_TOKEN");
      expect(h.calls).toEqual([]);
    }
  });
  test("the token never appears in output, whatever the server says", async () => {
    for (const reply of [{ status: 401, body: { ok: false, error: TOKEN } }, { status: 500, body: { error: TOKEN } }, { throws: `connect failed for ${TOKEN}` }]) {
      const h = harness({ replies: [reply] });
      expect(await h.run(["list"])).toBe(1);
      expect(everything(h)).not.toContain(TOKEN);
    }
  });
});

describe("failures are calm and exit 1", () => {
  test.each([
    [401, /refused the token/i], [503, /no admin token/i], [404, /no tombstone/i], [429, /too many/i], [500, /went wrong/i],
  ])("status %s", async (status, message) => {
    const h = harness({ replies: [{ status, body: { ok: false, error: "x" } }] });
    expect(await h.run(["approve", ID])).toBe(1);
    expect(h.err.join("\n")).toMatch(message);
  });
  test("a network error is reported without the URL's secrets or a stack trace", async () => {
    const h = harness({ replies: [{ throws: "fetch failed" }] });
    expect(await h.run(["list"])).toBe(1);
    expect(h.err.join("\n")).toMatch(/could not reach/i);
    expect(h.err.join("\n")).not.toMatch(/\bat \S+:\d+/);
  });
});

describe("scripts/graveyard-admin.mjs", () => {
  test("with no arguments prints usage and exits 2 without touching the Keychain or the network", () => {
    const run = spawnSync("node", [join(import.meta.dirname, "../graveyard-admin.mjs")], { encoding: "utf8" });
    expect(run.status).toBe(2);
    expect(run.stderr).toContain("Usage");
  });
});
