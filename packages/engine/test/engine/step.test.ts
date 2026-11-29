import { describe, expect, it } from "vitest";
import { EngineEventSchema, SessionStateSchema, VerdictSchema, type SessionState, type StepInput } from "../../src/api.ts";
import { EXPLANATION_KEYS } from "../../src/explain.ts";
import type { Signal } from "../../src/signals.ts";
import { initialState, step } from "../../src/step.ts";
import { FIXTURE_CONFIG } from "./fixtures/lexicon.ts";

const SESSION = "S0123456789abcde";

function input(texts: readonly string[], overrides: Partial<StepInput> = {}): StepInput {
  return {
    now: 1000,
    lang: "en",
    window: texts.map((text, i) => ({ id: `u${i + 1}`, t: i, text })),
    candidates: [],
    ...overrides,
  };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function run(state: SessionState, texts: readonly string[], overrides: Partial<StepInput> = {}) {
  return step(state, input(texts, overrides), FIXTURE_CONFIG);
}

describe("initialState", () => {
  it("is a valid, empty session", () => {
    const state = initialState(SESSION);
    expect(SessionStateSchema.parse(state)).toEqual(state);
    expect(state.stage).toBe(0);
    expect(state.risk).toBe(0);
    expect(state.fused).toEqual({});
    expect(state.fired).toEqual({ cut_in: false, taar: false, keen: false });
    expect(state.updatedAt).toBeNull();
  });
});

describe("step", () => {
  it("returns a schema-valid verdict with explain.none for an empty window of small talk", () => {
    const { verdict, events, state } = run(initialState(SESSION), ["hello how are you"]);
    expect(VerdictSchema.parse(verdict)).toEqual(verdict);
    expect(verdict).toMatchObject({ stage: 0, risk: 0, cutIn: false, keen: false, explanation: ["explain.none"] });
    expect(events).toEqual([]);
    expect(state.updatedAt).toBe(1000);
  });

  it("matches lexicon phrases and returns the accepted signals", () => {
    const { accepted, verdict } = run(initialState(SESSION), ["this is the cyber crime branch"]);
    expect(accepted).toEqual([
      { type: "AUTHORITY_CLAIM", confidence: 0.8, source: "lexicon", evidence: "cyber crime branch", utteranceId: "u1" },
    ]);
    expect(verdict.stage).toBe(1);
    expect(verdict.signals.map((s) => s.type)).toEqual(["AUTHORITY_CLAIM"]);
  });

  it("re-redacts the window before grounding model candidates (R8.2)", () => {
    const candidate = (evidence: string): Signal => ({
      type: "CREDENTIAL_REQUEST", confidence: 0.9, source: "llm", evidence, utteranceId: "u1",
    });
    const text = "my number is 9876543210 please";
    const raw = run(initialState(SESSION), [text], { candidates: [candidate("9876543210")] });
    expect(raw.accepted).toEqual([]);
    const redacted = run(initialState(SESSION), [text], { candidates: [candidate("[NUM]")] });
    expect(redacted.accepted.map((s) => s.evidence)).toEqual(["[NUM]"]);
  });

  it("quotes evidence from the redacted text, never the raw digits (R8.2)", () => {
    const { accepted } = run(initialState(SESSION), ["otp 9876543210"]);
    expect(accepted.map((s) => s.evidence)).toEqual(["otp"]);
    expect(JSON.stringify(accepted)).not.toContain("9876543210");
  });

  it("emits cut_in, taar and keen in order when authority and payment arrive three windows apart (R8.4, R8.5)", () => {
    let state = initialState(SESSION);
    const first = run(state, ["this is the cyber crime branch"], { now: 10 });
    state = first.state;
    expect(first.events).toEqual([]);
    const second = run(state, ["how are you today", "fine thanks"], { now: 20 });
    state = second.state;
    expect(second.events).toEqual([]);
    const third = run(state, ["move it to the safe account"], { now: 30 });
    expect(third.events.map((e) => e.type)).toEqual(["cut_in", "taar", "keen"]);
    expect(third.events.map((e) => e.at)).toEqual([30, 30, 30]);
    expect(third.verdict).toMatchObject({ stage: 5, cutIn: true, keen: true });
    expect(third.verdict.risk).toBeGreaterThanOrEqual(85);
    for (const event of third.events) expect(EngineEventSchema.parse(event)).toEqual(event);
  });

  it("names events <sessionId>-<type> (R8.3)", () => {
    const { events } = run(initialState(SESSION), ["cyber crime branch safe account"]);
    expect(events.map((e) => e.id)).toEqual([`${SESSION}-cut_in`, `${SESSION}-taar`, `${SESSION}-keen`]);
  });

  it("fires the cut-in and taar on isolation alone, and the keen later (R8.4)", () => {
    const one = run(initialState(SESSION), ["do not tell anyone"]);
    expect(one.events.map((e) => e.type)).toEqual(["cut_in", "taar"]);
    expect(one.verdict.keen).toBe(false);
    const two = run(one.state, ["read me the otp"]);
    expect(two.events.map((e) => e.type)).toEqual(["keen"]);
  });

  it("does not fire again from a restored state (R8.6)", () => {
    const first = run(initialState(SESSION), ["cyber crime branch safe account"]);
    const restored = SessionStateSchema.parse(JSON.parse(JSON.stringify(first.state)));
    const again = run(restored, ["cyber crime branch safe account"], { now: 2000 });
    expect(again.events).toEqual([]);
    expect(again.verdict.keen).toBe(true);
  });

  it("fires only the events whose flag is unset in a partly restored state", () => {
    const first = run(initialState(SESSION), ["do not tell anyone"]);
    const restored: SessionState = { ...first.state, fired: { cut_in: true, taar: false, keen: false } };
    const next = run(restored, ["do not tell anyone"], { now: 5 });
    expect(next.events.map((e) => e.type)).toEqual(["taar"]);
  });

  it("keeps a signal after its utterance leaves the window (R6.4)", () => {
    const first = run(initialState(SESSION), ["do not tell anyone"]);
    const second = run(first.state, ["nothing to see here"]);
    expect(second.verdict.stage).toBe(3);
    expect(second.verdict.signals.map((s) => s.type)).toEqual(["ISOLATION_DEMAND"]);
    expect(second.accepted).toEqual([]);
  });

  it("does not mutate its arguments (R8.3)", () => {
    const state = run(initialState(SESSION), ["do not tell anyone"]).state;
    const stepInput = input(["cyber crime branch safe account"], {
      candidates: [{ type: "ACCUSATION", confidence: 0.9, source: "llm", evidence: "cyber", utteranceId: "u1" }],
    });
    const stateBefore = clone(state);
    const inputBefore = clone(stepInput);
    step(state, stepInput, FIXTURE_CONFIG);
    expect(state).toEqual(stateBefore);
    expect(stepInput).toEqual(inputBefore);
  });

  it("returns new objects and a fresh `fired` record", () => {
    const state = initialState(SESSION);
    const { state: next } = run(state, ["hello"]);
    expect(next).not.toBe(state);
    expect(next.fired).not.toBe(state.fired);
    expect(state.fired).toEqual({ cut_in: false, taar: false, keen: false });
  });

  it("is deterministic: the same input twice gives the same result (R8.3)", () => {
    const state = initialState(SESSION);
    const a = run(state, ["cyber crime branch safe account"]);
    const b = run(state, ["cyber crime branch safe account"]);
    expect(a).toEqual(b);
  });

  it("returns only explanation keys from EXPLANATION_KEYS, capped by the weights (R9)", () => {
    const { verdict } = run(initialState(SESSION), ["cyber crime branch safe account otp right now do not tell anyone"]);
    expect(verdict.explanation.length).toBeLessThanOrEqual(3);
    for (const key of verdict.explanation) expect(EXPLANATION_KEYS).toContain(key);
    expect(verdict.explanation[0]).toBe("explain.combo.authority_payment");
  });

  it("accepts a lower-confidence model signal only when confirmed (R4.3)", () => {
    const weak: Signal = { type: "ISOLATION_DEMAND", confidence: 0.5, source: "llm", evidence: "tell anyone", utteranceId: "u1" };
    const alone = run(initialState(SESSION), ["hello tell anyone"], { candidates: [weak] });
    expect(alone.accepted).toEqual([]);
    const confirmed = run(initialState(SESSION), ["do not tell anyone"], { candidates: [weak] });
    expect(confirmed.accepted.map((s) => s.source)).toEqual(["lexicon", "llm"]);
  });

  it("reads lang without letting it change the result (R8.7)", () => {
    const state = initialState(SESSION);
    const en = run(state, ["cyber crime branch safe account"], { lang: "en" });
    const ta = run(state, ["cyber crime branch safe account"], { lang: "ta" });
    expect(ta).toEqual(en);
  });

  it("uses the thresholds from the weights, with no numbers of its own", () => {
    const { verdict } = run(initialState(SESSION), ["read me the otp"]);
    expect(verdict.stage).toBe(5);
    expect(verdict.risk).toBeGreaterThanOrEqual(70);
    expect(verdict.keen).toBe(true);
  });
});
