// ops-hardening 2.1 (R3.1, R3.2): the route policy table and the registry test.
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.ts";
import { ALL_LIMITS } from "../../src/limits/all-limits.ts";
import { ROUTE_POLICY, matchPolicy } from "../../src/policy/routes.ts";

const registered = () =>
  createApp().routes.filter((r) => r.method !== "ALL").map((r) => `${r.method} ${r.path}`).sort();
const tabled = () => ROUTE_POLICY.map((p) => `${p.method} ${p.path}`).sort();

describe("registry (R3.1)", () => {
  it("every registered route has a policy row", () => {
    const missing = registered().filter((r) => !tabled().includes(r));
    expect(missing).toEqual([]);
  });

  it("every policy row has a registered route", () => {
    const extra = tabled().filter((r) => !registered().includes(r));
    expect(extra).toEqual([]);
  });

  it("has no duplicate rows", () => {
    expect(new Set(tabled()).size).toBe(tabled().length);
  });
});

describe("limits (R3.2)", () => {
  // These routes check an HMAC credential or secret before any counter, D1 or room call.
  const EXEMPT = [
    "DELETE /api/guardian/me", "DELETE /api/stations/me", "DELETE /api/stations/me/guardians/:gid",
    "GET /api/graveyard", "GET /api/guardian/live", "GET /api/health", "GET /api/stations/me", "GET /ws/sessions/:id",
    "POST /api/telegram/webhook",
  ];

  it("a row names real limits or gives a written reason, and only the listed routes are exempt", () => {
    const exempt = ROUTE_POLICY.filter((p) => !Array.isArray(p.limits)).map((p) => `${p.method} ${p.path}`).sort();
    expect(exempt).toEqual(EXEMPT);
    for (const p of ROUTE_POLICY) {
      if (Array.isArray(p.limits)) {
        expect(p.limits.length).toBeGreaterThan(0);
        for (const name of p.limits) expect(Object.keys(ALL_LIMITS)).toContain(name);
      } else {
        expect((p.limits as { exempt: string }).exempt.length).toBeGreaterThan(10);
      }
    }
  });

  it("only GET /api/health needs no secret", () => {
    const none = ROUTE_POLICY.filter((p) => p.needs.length === 0).map((p) => `${p.method} ${p.path}`);
    expect(none).toEqual(["GET /api/health"]);
  });

  it("every limit in the tables is used by some route or is the per-session model budget", () => {
    const used = new Set(ROUTE_POLICY.flatMap((p) => (Array.isArray(p.limits) ? p.limits : [])));
    expect([...Object.keys(ALL_LIMITS)].filter((k) => !used.has(k as never))).toEqual([]);
  });

  it("every route that reads a body has a byte limit and the others take none", () => {
    const withBody = ["/api/analyze", "/api/graveyard", "/api/pair", "/api/sessions", "/api/stations", "/api/telegram/webhook"];
    for (const p of ROUTE_POLICY) expect(p.bodyLimit > 0).toBe(withBody.includes(p.path) && p.method === "POST");
    const limit = (path: string) => ROUTE_POLICY.find((p) => p.path === path)?.bodyLimit;
    expect(limit("/api/analyze")).toBe(16 * 1024);
    for (const path of ["/api/sessions", "/api/stations", "/api/pair"]) expect(limit(path)).toBe(2 * 1024);
    expect(limit("/api/telegram/webhook")).toBe(64 * 1024);
    expect(limit("/api/graveyard")).toBe(8 * 1024);
  });
});

describe("matchPolicy", () => {
  it("matches parameterised paths", () => {
    expect(matchPolicy("DELETE", "/api/stations/me/guardians/g_123")?.path).toBe("/api/stations/me/guardians/:gid");
    expect(matchPolicy("GET", "/ws/sessions/Sess_0123456789a")?.origin).toBe("ws");
  });
  it("matches on method, and treats HEAD as GET", () => {
    expect(matchPolicy("GET", "/api/analyze")).toBeNull();
    expect(matchPolicy("HEAD", "/api/health")?.path).toBe("/api/health");
    expect(matchPolicy("post", "/api/pair")?.path).toBe("/api/pair");
  });
  it("does not match extra segments, an empty parameter or a trailing slash", () => {
    expect(matchPolicy("GET", "/api/stations/me/extra")).toBeNull();
    expect(matchPolicy("DELETE", "/api/stations/me/guardians/")).toBeNull();
    expect(matchPolicy("GET", "/api/health/")).toBeNull();
    expect(matchPolicy("GET", "/api/healthx")).toBeNull();
  });
  it("treats regex characters in a path literally", () => {
    expect(matchPolicy("GET", "/api/h.alth")).toBeNull();
  });
});
