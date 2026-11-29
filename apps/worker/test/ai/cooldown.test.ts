import { describe, expect, it } from "vitest";
import { AI_CONFIG, GROQ_MODEL, WORKERS_AI_MODEL } from "../../src/ai/config.ts";
import { createCooldown } from "../../src/ai/cooldown.ts";
import { outcomeOf } from "../../src/ai/types.ts";
import type { FailureKind } from "../../src/ai/types.ts";
describe("cooldown", () => {
  it("R4.4 cools a provider until the given number of seconds has passed", () => {
    const cooldown = createCooldown();
    cooldown.coolFor("groq", 1_000, 10);
    expect(cooldown.isCooling("groq", 1_000)).toBe(true);
    expect(cooldown.isCooling("groq", 10_999)).toBe(true);
    expect(cooldown.isCooling("groq", 11_000)).toBe(false);
  });
  it("R4.4 caps the period at 60 seconds", () => {
    const cooldown = createCooldown();
    cooldown.coolFor("groq", 0, 3_600);
    expect(cooldown.isCooling("groq", 59_999)).toBe(true);
    expect(cooldown.isCooling("groq", 60_000)).toBe(false);
  });
  it.each([undefined, 0, -5, Number.NaN, Number.POSITIVE_INFINITY])("R4.4 uses 30 seconds for %s", (seconds) => {
    const cooldown = createCooldown();
    cooldown.coolFor("groq", 0, seconds);
    expect(cooldown.isCooling("groq", 29_999)).toBe(true);
    expect(cooldown.isCooling("groq", 30_000)).toBe(false);
  });
  it("keeps providers apart and never cools one that was not told to", () => {
    const cooldown = createCooldown();
    cooldown.coolFor("groq", 0, 30);
    expect(cooldown.isCooling("workers_ai", 1)).toBe(false);
  });
  it("a second 429 never shortens the cooldown", () => {
    const cooldown = createCooldown();
    cooldown.coolFor("groq", 0, 50);
    cooldown.coolFor("groq", 1_000, 5);
    expect(cooldown.isCooling("groq", 40_000)).toBe(true);
  });
  it("isolates do not share state", () => {
    const a = createCooldown();
    a.coolFor("groq", 0, 30);
    expect(createCooldown().isCooling("groq", 1)).toBe(false);
  });
});
describe("outcomeOf (D15)", () => {
  const table: readonly (readonly [FailureKind | "parse_failed" | null, string])[] = [
    [null, "ok"],
    ["timeout", "timeout"],
    ["rate_limited", "rate_limited"],
    ["http_error", "http_error"],
    ["network", "http_error"],
    ["bad_shape", "schema_error"],
    ["parse_failed", "schema_error"],
  ];
  it.each(table)("maps %s to %s", (kind, outcome) => {
    expect(outcomeOf(kind)).toBe(outcome);
  });
});
describe("config", () => {
  it("R10.1 the Workers AI model is the confirmed default (D13, D39)", () => {
    expect(WORKERS_AI_MODEL).toBe("@cf/openai/gpt-oss-20b");
    expect(GROQ_MODEL).toBe("openai/gpt-oss-20b");
  });
  it("R4.2 gives each provider 2.5 seconds", () => {
    expect(AI_CONFIG.providerTimeoutMs).toBe(2500);
  });
});
