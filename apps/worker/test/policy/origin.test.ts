// ops-hardening 2.2 (R2.1-R2.3): originVerdict, and property P57.
import { describe, expect } from "vitest";
import { fc, test } from "../../../../packages/engine/test/ai/fc.ts";
import { it } from "vitest";
import { originVerdict, type OriginRule } from "../../src/policy/origin.ts";
import { originAllowed } from "../../src/routes/ws.ts";
import { bare, makeEnv } from "./helpers.ts";

const OWN = "https://keen.keen-operator.workers.dev/api/pair";
const LOCAL = "http://localhost:8787/api/pair";
const verdict = (over: Partial<Parameters<typeof originVerdict>[0]>) =>
  originVerdict({ method: "POST", rule: "browser", origin: null, secFetchSite: null, requestUrl: OWN, ...over });

describe("originVerdict", () => {
  it("allows a mutating request from the Worker's own origin", () => {
    expect(verdict({ origin: "https://keen.keen-operator.workers.dev", secFetchSite: "same-origin" })).toBe("allow");
  });
  it("denies another origin, a malformed origin and the opaque origin", () => {
    for (const origin of ["https://evil.example", "http://keen.keen-operator.workers.dev", "null", "not a url", ""]) {
      expect(verdict({ origin })).toBe("deny");
    }
  });
  it("denies Sec-Fetch-Site: cross-site even with no Origin", () => {
    expect(verdict({ secFetchSite: "cross-site" })).toBe("deny");
    expect(verdict({ secFetchSite: "Cross-Site" })).toBe("deny");
  });
  it("allows same-site and none (a user typing the address)", () => {
    expect(verdict({ secFetchSite: "same-site" })).toBe("allow");
    expect(verdict({ secFetchSite: "none" })).toBe("allow");
  });
  it("treats a request with no Origin and no Sec-Fetch-Site as a non-browser client (R2.2)", () => {
    expect(verdict({})).toBe("allow");
  });
  it("lets safe methods through the browser rule", () => {
    expect(verdict({ method: "GET", origin: "https://evil.example", secFetchSite: "cross-site" })).toBe("allow");
  });
  it("allows localhost origins only when the request host is local too", () => {
    expect(verdict({ origin: "http://localhost:5173", requestUrl: LOCAL })).toBe("allow");
    expect(verdict({ origin: "http://127.0.0.1:5173", requestUrl: LOCAL })).toBe("allow");
    expect(verdict({ origin: "http://localhost:5173", requestUrl: OWN })).toBe("deny");
  });
  it("exempts the Telegram webhook (R2.2)", () => {
    expect(verdict({ rule: "exempt", origin: "https://evil.example", secFetchSite: "cross-site" })).toBe("allow");
  });
  it("requires a matching Origin for WebSocket upgrades (R2.3)", () => {
    expect(verdict({ method: "GET", rule: "ws" })).toBe("deny");
    expect(verdict({ method: "GET", rule: "ws", origin: "https://evil.example" })).toBe("deny");
    expect(verdict({ method: "GET", rule: "ws", origin: "https://keen.keen-operator.workers.dev" })).toBe("allow");
  });
});

const origins = fc.oneof(
  fc.constant(null), fc.constant("null"), fc.constant(""), fc.string(),
  fc.constantFrom("https://keen.keen-operator.workers.dev", "http://localhost:5173", "http://127.0.0.1:8787", "https://evil.example", "http://keen.keen-operator.workers.dev"),
  fc.webUrl().map((u) => new URL(u).origin),
);
const sites = fc.constantFrom(null, "same-origin", "same-site", "cross-site", "none", "weird");
const urls = fc.constantFrom(OWN, LOCAL);
const methods = fc.constantFrom("GET", "HEAD", "POST", "PUT", "PATCH", "DELETE");
const rules = fc.constantFrom<OriginRule>("browser", "ws", "exempt");

describe("P57 · R2.1-R2.3 the Origin rule admits only what it should", () => {
  test.prop([methods, rules, origins, sites, urls], { numRuns: 300 })("matches the written rule", (method, rule, origin, secFetchSite, requestUrl) => {
    const got = originVerdict({ method, rule, origin, secFetchSite, requestUrl });
    const own = origin !== null && (() => { try { return originAllowed(origin, new URL(requestUrl)); } catch { return false; } })();
    const safe = method === "GET" || method === "HEAD";
    const expected =
      rule === "exempt" ? "allow"
      : rule === "ws" ? (own ? "allow" : "deny")
      : safe ? "allow"
      : secFetchSite === "cross-site" || (origin !== null && !own) ? "deny" : "allow";
    expect(got).toBe(expected);
  });
  it("is the same function for ws as the upgrade route's own check", () => {
    expect(originAllowed("https://keen.keen-operator.workers.dev", new URL(OWN))).toBe(true);
  });
});

describe("P57 · R2.1 through the app: a denied request gets 403 without its handler or its body", () => {
  test.prop([fc.constantFrom("POST", "DELETE"), origins, sites], { numRuns: 120 })("403 iff the verdict is deny", async (method, origin, site) => {
    const path = method === "POST" ? "/api/pair" : "/api/guardian/me";
    let ran = 0;
    const app = bare((a) => { a.post("/api/pair", (c) => { ran += 1; return c.json({ ok: true }); }); a.delete("/api/guardian/me", (c) => { ran += 1; return c.json({ ok: true }); }); });
    const headers: Record<string, string> = { ...(origin !== null ? { origin } : {}), ...(site !== null ? { "sec-fetch-site": site } : {}) };
    const request = new Request(`https://keen.keen-operator.workers.dev${path}`, { method, headers, body: method === "POST" ? "{}" : null });
    const res = await app.request(request, undefined, await makeEnv());
    const verdict = originVerdict({ method, rule: "browser", origin, secFetchSite: site, requestUrl: request.url });
    expect(res.status === 403).toBe(verdict === "deny");
    expect(ran).toBe(verdict === "deny" ? 0 : 1);
    if (verdict === "deny") expect(request.bodyUsed).toBe(false);
  });
});
