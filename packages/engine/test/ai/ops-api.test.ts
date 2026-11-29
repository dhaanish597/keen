import { describe, expect, it } from "vitest";
import { HealthResponseSchema, LabResponseSchema, OUTCOMES } from "../../src/ai/ops-api.ts";
const health = {
  ok: true,
  service: "keen",
  version: "0.0.0",
  providers: {
    groq: { configured: true, model: "openai/gpt-oss-20b" },
    workersAi: { configured: true, model: "@cf/openai/gpt-oss-20b" },
  },
};
const zeroOutcomes = Object.fromEntries(OUTCOMES.map((o) => [o, 0]));
const stats = { calls: 2, ok: 1, retries: 0, outcomes: { ...zeroOutcomes, ok: 1, timeout: 1 }, p50Ms: 800, p95Ms: 2400 };
const empty = { calls: 0, ok: 0, retries: 0, outcomes: zeroOutcomes, p50Ms: null, p95Ms: null };
const lab = {
  ok: true,
  windowHours: 24,
  providers: { groq: stats, workers_ai: empty, lexicon: empty },
  degradedResponses: 1,
  totalResponses: 3,
};
describe("HealthResponseSchema", () => {
  it("R8.1 accepts a sample body", () => {
    expect(HealthResponseSchema.safeParse(health).success).toBe(true);
  });
  it("R8.3 rejects an extra secret-like field at any level", () => {
    expect(HealthResponseSchema.safeParse({ ...health, groqKey: "x" }).success).toBe(false);
    const nested = { ...health, providers: { ...health.providers, groq: { ...health.providers.groq, keyLength: 56 } } };
    expect(HealthResponseSchema.safeParse(nested).success).toBe(false);
  });
  it("rejects ok: false and a missing provider", () => {
    expect(HealthResponseSchema.safeParse({ ...health, ok: false }).success).toBe(false);
    expect(HealthResponseSchema.safeParse({ ...health, providers: { groq: health.providers.groq } }).success).toBe(false);
  });
});
describe("LabResponseSchema", () => {
  it("R9.1 accepts a sample body, with null percentiles for an empty provider", () => {
    expect(LabResponseSchema.safeParse(lab).success).toBe(true);
  });
  it("rejects an extra field, an unknown provider and a window other than 24 hours", () => {
    expect(LabResponseSchema.safeParse({ ...lab, apiKey: "x" }).success).toBe(false);
    expect(LabResponseSchema.safeParse({ ...lab, providers: { ...lab.providers, other: empty } }).success).toBe(false);
    expect(LabResponseSchema.safeParse({ ...lab, windowHours: 12 }).success).toBe(false);
  });
  it("rejects a missing outcome count and negative counts", () => {
    const missing = { ...stats, outcomes: { ok: 1 } };
    expect(LabResponseSchema.safeParse({ ...lab, providers: { ...lab.providers, groq: missing } }).success).toBe(false);
    expect(LabResponseSchema.safeParse({ ...lab, totalResponses: -1 }).success).toBe(false);
  });
});
