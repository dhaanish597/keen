import { describe, expect, it } from "vitest";
import { routeAnalyze } from "../../src/ai/router.ts";
import type { RouterDeps } from "../../src/ai/router.ts";
import { budget, fakeClock, fakeProvider, signalsJson, testCooldown, text } from "../support/fake-providers.ts";
import type { Step } from "../support/fake-providers.ts";
import type { CompletionResult } from "../../src/ai/types.ts";
import type { AnalyzeRequest } from "@keen/engine";
const request: AnalyzeRequest = {
  lang: "en",
  window: [
    { id: "u1", t: 0, text: "this is the cyber crime branch" },
    { id: "u2", t: 4, text: "do not tell your family" },
  ],
};
const good = signalsJson({ type: "AUTHORITY_CLAIM", confidence: 0.9, evidence: "cyber crime branch", utteranceId: "u1" });
function setup(groq: readonly Step[], workers: readonly Step[], over: Partial<RouterDeps> = {}) {
  const g = fakeProvider("groq", groq);
  const w = fakeProvider("workers_ai", workers);
  const cooldown = testCooldown();
  const deps: RouterDeps = {
    providers: [g, w],
    budget: budget(40),
    cooldown,
    now: fakeClock(),
    timeoutMs: 40,
    systemPrompt: "SYSTEM",
    ...over,
  };
  return { g, w, cooldown, deps };
}
const success = (r: Awaited<ReturnType<typeof routeAnalyze>>) => (r.response.ok ? r.response : null);
describe("routeAnalyze", () => {
  it("R4.1 uses Groq first and does not call Workers AI after a success", async () => {
    const { g, w, deps } = setup([good], [good]);
    const result = await routeAnalyze(deps, request);
    expect(success(result)).toMatchObject({ ok: true, provider: "groq", model: "groq-model", degraded: false });
    expect(success(result)?.signals).toHaveLength(1);
    expect(g.calls).toHaveLength(1);
    expect(w.calls).toHaveLength(0);
    expect(result.attempts).toEqual([
      { provider: "groq", model: "groq-model", latencyMs: expect.any(Number), ok: true, degraded: false, retry: false, outcome: "ok" },
    ]);
  });
  it("R2.1 sends the system prompt and the rendered, escaped window", async () => {
    const { g, deps } = setup([good], []);
    await routeAnalyze(deps, request);
    expect(g.calls[0]?.messages).toEqual([
      { role: "system", content: "SYSTEM" },
      { role: "user", content: '<transcript lang="en">\n[u1] this is the cyber crime branch\n[u2] do not tell your family\n</transcript>' },
    ]);
  });
  it("R4.1 falls to Workers AI when Groq fails, and records both attempts", async () => {
    const { deps } = setup([{ ok: false, kind: "http_error" }], [good]);
    const result = await routeAnalyze(deps, request);
    expect(success(result)?.provider).toBe("workers_ai");
    expect(result.attempts.map((a) => [a.provider, a.ok, a.outcome])).toEqual([
      ["groq", false, "http_error"],
      ["workers_ai", true, "ok"],
    ]);
  });
  it("R4.3 sends one repair attempt built from the bad output, then succeeds", async () => {
    const { g, w, deps } = setup([text("not json"), good], [good]);
    const result = await routeAnalyze(deps, request);
    expect(success(result)?.provider).toBe("groq");
    expect(g.calls).toHaveLength(2);
    expect(w.calls).toHaveLength(0);
    const repair = g.calls[1]?.messages ?? [];
    expect(repair).toHaveLength(4);
    expect(repair[2]).toEqual({ role: "assistant", content: "not json" });
    expect(result.attempts.map((a) => [a.retry, a.outcome])).toEqual([[false, "schema_error"], [true, "ok"]]);
  });
  it("R4.2 the repair shares the first attempt's abort signal", async () => {
    const { g, deps } = setup([text("nope"), good], []);
    await routeAnalyze(deps, request);
    expect(g.calls[1]?.signal).toBe(g.calls[0]?.signal);
  });
  it("R4.3 a second parse failure moves on to the next provider, with no second repair", async () => {
    const { g, w, deps } = setup([text("bad"), text("still bad")], [good]);
    const result = await routeAnalyze(deps, request);
    expect(g.calls).toHaveLength(2);
    expect(success(result)?.provider).toBe("workers_ai");
    expect(w.calls).toHaveLength(1);
  });
  it("R4.3 a timeout is not repaired", async () => {
    const { g, w, deps } = setup(["hang"], [good]);
    const result = await routeAnalyze(deps, request);
    expect(g.calls).toHaveLength(1);
    expect(w.calls).toHaveLength(1);
    expect(result.attempts[0]).toMatchObject({ provider: "groq", ok: false, outcome: "timeout" });
  });
  it("R4.3 a provider that answers after the signal fired is a timeout, not a repair", async () => {
    const base = fakeProvider("groq", []);
    const slow = {
      ...base,
      async complete(): Promise<CompletionResult> {
        await new Promise((r) => setTimeout(r, 60));
        return text("bad");
      },
    };
    const { deps } = setup([], [good], { providers: [slow, fakeProvider("workers_ai", [good])] });
    const result = await routeAnalyze(deps, request);
    expect(success(result)?.provider).toBe("workers_ai");
    expect(result.attempts[0]).toMatchObject({ provider: "groq", outcome: "timeout" });
    expect(result.attempts.filter((a) => a.provider === "groq")).toHaveLength(1);
  });
  it("R4.4 a 429 cools Groq for retry-after, skips repair, and moves on", async () => {
    const { g, w, cooldown, deps } = setup([{ ok: false, kind: "rate_limited", retryAfterS: 12 }], [good]);
    const result = await routeAnalyze(deps, request);
    expect(cooldown.log).toEqual([["groq", 12]]);
    expect(g.calls).toHaveLength(1);
    expect(success(result)?.provider).toBe("workers_ai");
    expect(w.calls).toHaveLength(1);
    expect(result.attempts[0]?.outcome).toBe("rate_limited");
  });
  it("R4.4 a cooling provider is skipped without spending budget", async () => {
    const { g, w, cooldown, deps } = setup([good], [good]);
    cooldown.coolFor("groq", deps.now(), 60);
    const b = budget(40);
    const result = await routeAnalyze({ ...deps, budget: b }, request);
    expect(g.calls).toHaveLength(0);
    expect(w.calls).toHaveLength(1);
    expect(b.used()).toBe(1);
    expect(success(result)?.provider).toBe("workers_ai");
  });
  it("R4.5 a thrown provider error counts as a network failure and the next provider runs", async () => {
    const { deps } = setup(["throw"], [good]);
    const result = await routeAnalyze(deps, request);
    expect(success(result)?.provider).toBe("workers_ai");
    expect(result.attempts[0]).toMatchObject({ ok: false, outcome: "http_error" });
  });
  it("R4.1 falls to lexicon-only when every provider fails", async () => {
    const { deps } = setup([{ ok: false, kind: "timeout" }], [{ ok: false, kind: "bad_shape" }]);
    const result = await routeAnalyze(deps, request);
    expect(result.response).toEqual({ ok: true, signals: [], provider: "lexicon", model: "none", latencyMs: expect.any(Number), degraded: true });
    expect(result.attempts.map((a) => [a.provider, a.outcome, a.degraded])).toEqual([
      ["groq", "timeout", false],
      ["workers_ai", "schema_error", false],
      ["lexicon", "schema_error", true],
    ]);
  });
  it("R4.7 degraded is false for a valid answer with no signals", async () => {
    const { deps } = setup([text('{"signals":[]}')], []);
    const result = await routeAnalyze(deps, request);
    expect(result.response).toMatchObject({ ok: true, signals: [], provider: "groq", degraded: false });
  });
  it("R6.3 consumes one unit before every attempt, repair included", async () => {
    const b = budget(40);
    const { deps } = setup([text("bad"), good], []);
    await routeAnalyze({ ...deps, budget: b }, request);
    expect(b.used()).toBe(2);
  });
  it("R6.3 with the budget spent, no provider is called and the lexicon row says rate_limited", async () => {
    const { g, w, deps } = setup([good], [good], { budget: budget(0) });
    const result = await routeAnalyze(deps, request);
    expect(g.calls.length + w.calls.length).toBe(0);
    expect(result.response).toMatchObject({ provider: "lexicon", degraded: true, signals: [] });
    expect(result.attempts).toHaveLength(1);
    expect(result.attempts[0]).toMatchObject({ provider: "lexicon", model: "none", degraded: true, outcome: "rate_limited" });
  });
  it("R6.3 a budget that runs out before the repair stops all model calls", async () => {
    const { g, w, deps } = setup([text("bad"), good], [good], { budget: budget(1) });
    const result = await routeAnalyze(deps, request);
    expect(g.calls).toHaveLength(1);
    expect(w.calls).toHaveLength(0);
    expect(result.response).toMatchObject({ provider: "lexicon", degraded: true });
    expect(result.attempts.at(-1)).toMatchObject({ provider: "lexicon", outcome: "schema_error" });
  });
  it("R4.6 / R6.3 no providers at all yields the lexicon response with rate_limited", async () => {
    const { deps } = setup([], [], { providers: [] });
    const result = await routeAnalyze(deps, request);
    expect(result.response).toMatchObject({ provider: "lexicon", degraded: true });
    expect(result.attempts[0]?.outcome).toBe("rate_limited");
  });
  it("R5.3 grounds signals against the window and drops the rest", async () => {
    const mixed = signalsJson(
      { type: "AUTHORITY_CLAIM", confidence: 0.9, evidence: "cyber crime branch", utteranceId: "u1" },
      { type: "ISOLATION_DEMAND", confidence: 0.9, evidence: "do not tell your family", utteranceId: "u1" },
      { type: "ISOLATION_DEMAND", confidence: 0.9, evidence: "made up words", utteranceId: "u2" },
      { type: "PAYMENT_DEMAND", confidence: 0.9, evidence: "transfer", utteranceId: "u9" },
    );
    const { deps } = setup([mixed], []);
    const result = await routeAnalyze(deps, request);
    expect(success(result)?.signals.map((s) => s.type)).toEqual(["AUTHORITY_CLAIM"]);
  });
  it("R5.3 does not filter by confidence", async () => {
    const low = signalsJson({ type: "ACCUSATION", confidence: 0.05, evidence: "cyber crime branch", utteranceId: "u1" });
    const { deps } = setup([low], []);
    expect(success(await routeAnalyze(deps, request))?.signals).toHaveLength(1);
  });
  it("R5.2 drops unknown types and marks signals as llm", async () => {
    const out = signalsJson(
      { type: "SECRET_PLAN", confidence: 1, evidence: "cyber crime branch", utteranceId: "u1" },
      { type: "AUTHORITY_CLAIM", confidence: 1, evidence: "cyber crime branch", utteranceId: "u1", source: "lexicon" },
    );
    const { deps } = setup([out], []);
    const signals = success(await routeAnalyze(deps, request))?.signals ?? [];
    expect(signals).toHaveLength(1);
    expect(signals[0]?.source).toBe("llm");
  });
  it("reports latency from the injected clock", async () => {
    const { deps } = setup([good], []);
    const result = await routeAnalyze({ ...deps, now: fakeClock(0, 25) }, request);
    expect(result.attempts[0]?.latencyMs).toBe(25);
    expect(success(result)?.latencyMs).toBeGreaterThanOrEqual(25);
  });
});
