import { describe, expect, it } from "vitest";
import {
  ANALYZE_LIMITS,
  AnalyzeRequestSchema,
  AnalyzeResponseSchema,
  EngineEventSchema,
  FusedSchema,
  SessionStateSchema,
  StepInputSchema,
  VerdictSchema,
} from "../../src/api.ts";

const SESSION_ID = "AbCd1234_-AbCd12";

function utterances(count: number): { id: string; t: number; text: string }[] {
  return Array.from({ length: count }, (_, i) => ({ id: `u${i}`, t: i, text: `line ${i}` }));
}

function request(over: Record<string, unknown> = {}): Record<string, unknown> {
  return { sessionId: SESSION_ID, lang: "en", window: utterances(2), ...over };
}

const signal = {
  type: "PAYMENT_DEMAND",
  confidence: 0.9,
  source: "llm",
  evidence: "send the money",
  utteranceId: "u1",
};

function success(over: Record<string, unknown> = {}): Record<string, unknown> {
  return { ok: true, signals: [signal], provider: "groq", model: "m", latencyMs: 120, degraded: false, ...over };
}

describe("AnalyzeRequestSchema (R11.2)", () => {
  it("accepts 1 and 6 utterances", () => {
    expect(AnalyzeRequestSchema.safeParse(request({ window: utterances(1) })).success).toBe(true);
    expect(AnalyzeRequestSchema.safeParse(request({ window: utterances(6) })).success).toBe(true);
  });

  it("makes sessionId optional", () => {
    const { sessionId: _sessionId, ...without } = request();
    expect(AnalyzeRequestSchema.safeParse(without).success).toBe(true);
  });

  it("limits the window to 6", () => {
    expect(ANALYZE_LIMITS.maxWindow).toBe(6);
    expect(AnalyzeRequestSchema.safeParse(request({ window: utterances(7) })).success).toBe(false);
    expect(AnalyzeRequestSchema.safeParse(request({ window: [] })).success).toBe(false);
  });

  it("rejects duplicate utterance ids", () => {
    const window = [...utterances(2), { id: "u0", t: 9, text: "again" }];
    expect(AnalyzeRequestSchema.safeParse(request({ window })).success).toBe(false);
  });

  it("accepts 500 characters of text and rejects 501 or none", () => {
    const at = (text: string) => AnalyzeRequestSchema.safeParse(request({ window: [{ id: "a", t: 0, text }] }));
    expect(at("x".repeat(500)).success).toBe(true);
    expect(at("x".repeat(501)).success).toBe(false);
    expect(at("").success).toBe(false);
  });

  it.each(["short", "AbCd1234_-AbCd1", "AbCd1234_-AbCd123", "AbCd1234_-AbCd1!", "AbCd1234 -AbCd12", ""])(
    "rejects the session id %j",
    (sessionId) => {
      expect(AnalyzeRequestSchema.safeParse(request({ sessionId })).success).toBe(false);
    },
  );

  it("rejects a bad language, a bad utterance id, a negative t and an extra field", () => {
    expect(AnalyzeRequestSchema.safeParse(request({ lang: "fr" })).success).toBe(false);
    for (const id of ["", "a".repeat(33), "bad id", "a/b"]) {
      expect(AnalyzeRequestSchema.safeParse(request({ window: [{ id, t: 0, text: "x" }] })).success).toBe(false);
    }
    expect(AnalyzeRequestSchema.safeParse(request({ window: [{ id: "a", t: -1, text: "x" }] })).success).toBe(false);
    expect(AnalyzeRequestSchema.safeParse(request({ extra: 1 })).success).toBe(false);
  });

  it("accepts a 32-character utterance id", () => {
    const window = [{ id: "a".repeat(32), t: 0, text: "x" }];
    expect(AnalyzeRequestSchema.safeParse(request({ window })).success).toBe(true);
  });
});

describe("AnalyzeResponseSchema (R11.3, R11.4)", () => {
  it("accepts a provider response and a failure", () => {
    expect(AnalyzeResponseSchema.safeParse(success()).success).toBe(true);
    expect(AnalyzeResponseSchema.safeParse(success({ provider: "workers_ai" })).success).toBe(true);
    expect(AnalyzeResponseSchema.safeParse({ ok: false, error: "Please try again in a moment." }).success).toBe(true);
  });

  it("accepts a lexicon-only response with no signals", () => {
    const lexiconOnly = success({ signals: [], provider: "lexicon", model: "none", latencyMs: 0, degraded: true });
    expect(AnalyzeResponseSchema.safeParse(lexiconOnly).success).toBe(true);
  });

  it("rejects the spelling workers-ai", () => {
    expect(AnalyzeResponseSchema.safeParse(success({ provider: "workers-ai" })).success).toBe(false);
  });

  it("rejects a lexicon provider that carries signals", () => {
    expect(AnalyzeResponseSchema.safeParse(success({ provider: "lexicon" })).success).toBe(false);
  });

  it("rejects more than 32 signals and an invalid signal", () => {
    expect(ANALYZE_LIMITS.maxSignals).toBe(32);
    expect(AnalyzeResponseSchema.safeParse(success({ signals: Array(33).fill(signal) })).success).toBe(false);
    expect(AnalyzeResponseSchema.safeParse(success({ signals: Array(32).fill(signal) })).success).toBe(true);
    expect(AnalyzeResponseSchema.safeParse(success({ signals: [{ ...signal, type: "HYPNOSIS" }] })).success).toBe(false);
  });

  it("rejects a bad latency and a missing field", () => {
    expect(AnalyzeResponseSchema.safeParse(success({ latencyMs: -1 })).success).toBe(false);
    expect(AnalyzeResponseSchema.safeParse(success({ latencyMs: 1.5 })).success).toBe(false);
    const { degraded: _degraded, ...missing } = success();
    expect(AnalyzeResponseSchema.safeParse(missing).success).toBe(false);
  });

  it("rejects an empty error and ok: false with extra success fields missing", () => {
    expect(AnalyzeResponseSchema.safeParse({ ok: false, error: "" }).success).toBe(false);
    expect(AnalyzeResponseSchema.safeParse({ ok: false }).success).toBe(false);
  });
});

describe("StepInputSchema (R8.1)", () => {
  const base = { now: 1000, lang: "hi", window: utterances(1), candidates: [signal] };

  it("parses a step input and keeps valid candidates", () => {
    const parsed = StepInputSchema.parse(base);
    expect(parsed.candidates).toEqual([signal]);
  });

  it("drops invalid candidates instead of failing", () => {
    const parsed = StepInputSchema.parse({ ...base, candidates: [signal, { type: "NOPE" }, 3] });
    expect(parsed.candidates).toEqual([signal]);
  });

  it("rejects more than 32 candidates, a bad now and a bad language", () => {
    expect(StepInputSchema.safeParse({ ...base, candidates: Array(33).fill(signal) }).success).toBe(false);
    expect(StepInputSchema.safeParse({ ...base, now: -1 }).success).toBe(false);
    expect(StepInputSchema.safeParse({ ...base, now: 1.5 }).success).toBe(false);
    expect(StepInputSchema.safeParse({ ...base, lang: "xx" }).success).toBe(false);
  });
});

describe("Verdict, event, fused set and session state", () => {
  const verdict = { stage: 5, risk: 90, cutIn: true, keen: true, explanation: ["explain.legit"], signals: [signal] };
  const event = { type: "keen", id: `${SESSION_ID}-keen`, at: 5, stage: 5, risk: 90 };
  const state = {
    version: 1,
    sessionId: SESSION_ID,
    stage: 0,
    risk: 0,
    fused: {},
    fired: { cut_in: false, taar: false, keen: false },
    updatedAt: null,
  };

  it("accepts a verdict and rejects a stage or risk out of range", () => {
    expect(VerdictSchema.safeParse(verdict).success).toBe(true);
    expect(VerdictSchema.safeParse({ ...verdict, stage: 6 }).success).toBe(false);
    expect(VerdictSchema.safeParse({ ...verdict, risk: 101 }).success).toBe(false);
    expect(VerdictSchema.safeParse({ ...verdict, risk: 1.5 }).success).toBe(false);
  });

  it("accepts only known explanation keys, one to three of them", () => {
    expect(VerdictSchema.safeParse({ ...verdict, explanation: ["free text"] }).success).toBe(false);
    expect(VerdictSchema.safeParse({ ...verdict, explanation: [] }).success).toBe(false);
    const four = Array(4).fill("explain.none");
    expect(VerdictSchema.safeParse({ ...verdict, explanation: four }).success).toBe(false);
  });

  it("accepts the three event types only", () => {
    expect(EngineEventSchema.safeParse(event).success).toBe(true);
    expect(EngineEventSchema.safeParse({ ...event, type: "hangup" }).success).toBe(false);
  });

  it("accepts a fused set only when each key matches its signal type", () => {
    expect(FusedSchema.safeParse({ PAYMENT_DEMAND: signal }).success).toBe(true);
    expect(FusedSchema.safeParse({ ACCUSATION: signal }).success).toBe(false);
    expect(FusedSchema.safeParse({ BOGUS: signal }).success).toBe(false);
  });

  it("accepts a fresh session state and rejects a wrong version", () => {
    expect(SessionStateSchema.safeParse(state).success).toBe(true);
    expect(SessionStateSchema.safeParse({ ...state, version: 2 }).success).toBe(false);
    expect(SessionStateSchema.safeParse({ ...state, updatedAt: 5 }).success).toBe(true);
    expect(SessionStateSchema.safeParse({ ...state, fired: { cut_in: true } }).success).toBe(false);
  });
});
