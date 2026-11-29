import { describe, expect, it } from "vitest";
import {
  GuardianLiveResponseSchema, PairRequestSchema, SeanceStatusResponseSchema, PairingCodeSchema, SessionCreateRequestSchema,
  SessionCreateResponseSchema, StationCreateRequestSchema,
} from "../../src/switchboard/api.ts";
describe("switchboard API schemas", () => {
  it("StationCreateRequest parses and normalises the nickname (R1.1, R1.2)", () => {
    expect(StationCreateRequestSchema.parse({ nickname: "  Amma ", lang: "hi" })).toEqual({ nickname: "Amma", lang: "hi" });
    expect(StationCreateRequestSchema.safeParse({ nickname: "Amma 123456", lang: "en" }).success).toBe(false);
    expect(StationCreateRequestSchema.safeParse({ nickname: "Amma", lang: "fr" }).success).toBe(false);
    expect(StationCreateRequestSchema.safeParse({ nickname: "Amma", lang: "en", x: 1 }).success).toBe(false);
  });
  it("PairingCode is at most 64 URL-safe characters (R3.2)", () => {
    expect(PairingCodeSchema.safeParse("S".repeat(56)).success).toBe(true);
    expect(PairingCodeSchema.safeParse("a".repeat(65)).success).toBe(false);
    expect(PairingCodeSchema.safeParse("a b").success).toBe(false);
    expect(PairRequestSchema.safeParse({ code: "abc_-123", lang: "ta" }).success).toBe(true);
  });
  it("SessionCreateRequest and the two response shapes (R7)", () => {
    expect(SessionCreateRequestSchema.safeParse({ mode: "demo", lang: "en" }).success).toBe(true);
    expect(SessionCreateRequestSchema.safeParse({ mode: "other", lang: "en" }).success).toBe(false);
    const live = { ok: true, mode: "live", sessionId: "abcdefghijklmnop", expiresAt: 1, stationToken: "t", guardians: [] };
    const demo = { ok: true, mode: "demo", sessionId: "abcdefghijklmnop", expiresAt: 1, stationToken: "t", demoGuardianUrl: "https://x.example/seance/abcdefghijklmnop#t=a" };
    expect(SessionCreateResponseSchema.safeParse(live).success).toBe(true);
    expect(SessionCreateResponseSchema.safeParse(demo).success).toBe(true);
    expect(SessionCreateResponseSchema.safeParse({ ...live, demoGuardianUrl: demo.demoGuardianUrl }).success).toBe(false);
  });
  it("GuardianLiveResponse (R5.3)", () => {
    expect(GuardianLiveResponseSchema.safeParse({ ok: true, live: false }).success).toBe(true);
    expect(GuardianLiveResponseSchema.safeParse({ ok: true, live: true, sessionId: "abcdefghijklmnop", guardianToken: "g", expiresAt: 5 }).success).toBe(true);
    expect(GuardianLiveResponseSchema.safeParse({ ok: true, live: true }).success).toBe(false);
  });
});
describe("SeanceStatusResponse (seance-view R3.2)", () => {
  it("is ok with state live or ended, and nothing else", () => {
    expect(SeanceStatusResponseSchema.safeParse({ ok: true, state: "live" }).success).toBe(true);
    expect(SeanceStatusResponseSchema.safeParse({ ok: true, state: "ended" }).success).toBe(true);
    expect(SeanceStatusResponseSchema.safeParse({ ok: true, state: "paused" }).success).toBe(false);
    expect(SeanceStatusResponseSchema.safeParse({ ok: true, state: "live", sessionId: "x" }).success).toBe(false);
    expect(SeanceStatusResponseSchema.safeParse({ ok: false, state: "live" }).success).toBe(false);
  });
});
