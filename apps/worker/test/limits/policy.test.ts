import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { LIMITS, analyzeChecks, buildCheck, modelCallCheck, modelCallChecks, sessionKey, windowStart } from "../../src/limits/policy.ts";
const DAY = 86_400_000;
describe("windowStart", () => {
  it("R6.1 floors to the UTC minute", () => {
    expect(windowStart(Date.UTC(2026, 10, 29, 10, 15, 59, 999), 60_000)).toBe(Date.UTC(2026, 10, 29, 10, 15));
  });
  it("R6.2 floors to the UTC day, so 00:00 UTC (05:30 IST) starts a new window", () => {
    expect(windowStart(Date.UTC(2026, 10, 29, 23, 59, 59), DAY)).toBe(Date.UTC(2026, 10, 29));
    expect(windowStart(Date.UTC(2026, 10, 30, 0, 0, 0), DAY)).toBe(Date.UTC(2026, 10, 30));
  });
  it("R9.3 floors to the UTC hour", () => {
    expect(windowStart(Date.UTC(2026, 10, 29, 10, 59, 59), 3_600_000)).toBe(Date.UTC(2026, 10, 29, 10));
  });
  it("R6.3 is 0 for a whole-session window", () => {
    expect(windowStart(Date.UTC(2026, 10, 29), null)).toBe(0);
  });
});
describe("LIMITS", () => {
  it("holds the numbers from the requirements", () => {
    expect(LIMITS.analyzePerSessionMinute).toEqual({ limit: 30, windowMs: 60_000 });
    expect(LIMITS.analyzePerIpDay).toEqual({ limit: 600, windowMs: DAY });
    expect(LIMITS.modelCallsPerSession).toEqual({ limit: 40, windowMs: null });
    expect(LIMITS.labPerIpHour).toEqual({ limit: 60, windowMs: 3_600_000 });
  });
});
describe("buildCheck", () => {
  const now = Date.UTC(2026, 10, 29, 10, 15, 30);
  it("expires a windowed row at the end of its window", () => {
    expect(buildCheck("k", LIMITS.analyzePerSessionMinute, now)).toEqual({
      key: "k",
      windowStart: Date.UTC(2026, 10, 29, 10, 15),
      limit: 30,
      expiresAt: Date.UTC(2026, 10, 29, 10, 16),
    });
  });
  it("R6.7 expires a whole-session row 2 days after creation", () => {
    expect(buildCheck("k", LIMITS.modelCallsPerSession, now)).toEqual({
      key: "k",
      windowStart: 0,
      limit: 40,
      expiresAt: now + 2 * DAY,
    });
  });
});
describe("sessionKey (privacy L4)", () => {
  const id = "Sess_0123456789abcdef";
  it("is 32 lowercase hex characters: SHA-256 of a prefixed ID, cut to 128 bits", async () => {
    const key = await sessionKey(id);
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(key).toBe(createHash("sha256").update(`rate-sess:${id}`).digest("hex").slice(0, 32));
  });
  it("is stable for one ID and differs between IDs", async () => {
    expect(await sessionKey(id)).toBe(await sessionKey(id));
    expect(await sessionKey(id)).not.toBe(await sessionKey(`${id}x`));
  });
  it("never contains the session ID", async () => {
    expect(await sessionKey(id)).not.toContain(id);
  });
  it("keeps the stable key prefixes and holds no raw session ID in any check", async () => {
    const key = await sessionKey(id);
    const now = Date.UTC(2026, 10, 29, 10, 15, 30);
    const checks = [...analyzeChecks(key, "client-1", now), modelCallCheck(key, now), ...modelCallChecks(key, now)];
    expect(checks.map((c) => c.key)).toEqual([`sess-min:${key}`, "ip-day:client-1", `calls:${key}`, `calls:${key}`, "calls-day:all"]);
    expect(JSON.stringify(checks)).not.toContain(id);
  });
});
