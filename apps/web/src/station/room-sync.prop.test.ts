// P61 · station side (bugfix-taar-stage-label L1): the alert the station sends carries the stage the verdict had when the
// taar fired, 0 to 5, and parses as a room message. Driven by the real engine, so the stages reached are the real ones.
import { fc, test } from "@fast-check/vitest";
import { describe, expect } from "vitest";
import { ENGINE_CONFIG, initialState, step, type EngineEvent } from "@keen/engine";
import { ClientMessageSchema } from "@keen/engine/switchboard";
import { alertFor } from "./room-sync.ts";
const TYPES = ["AUTHORITY_CLAIM", "ACCUSATION", "ISOLATION_DEMAND", "URGENCY_THREAT", "VERIFICATION_PRETEXT", "CREDENTIAL_REQUEST",
  "REMOTE_ACCESS", "PAYMENT_DEMAND", "PROMISE_OF_GAIN", "EMOTIONAL_LEVER", "LEGIT_MARKER"] as const;
function firstEvent(types: readonly (typeof TYPES)[number][], kind: "taar" | "keen"): EngineEvent | null {
  let state = initialState("S0123456789abcde");
  for (const [i, type] of types.entries()) {
    const window = [{ id: `u${i}`, t: i, text: "hello there" }];
    const candidates = [{ type, confidence: 1, source: "llm" as const, evidence: "hello", utteranceId: `u${i}` }];
    const out = step(state, { now: i + 1, lang: "en", window, candidates }, ENGINE_CONFIG);
    state = out.state;
    const hit = out.events.find((e) => e.type === kind);
    if (hit !== undefined) return hit;
  }
  return null;
}
const runs = fc.array(fc.constantFrom(...TYPES), { minLength: 1, maxLength: 8 });
describe("P61 · R10 R11 the station's alert names the stage the taar fired at", () => {
  test.prop([runs], { numRuns: 300 })("a taar alert has the verdict's stage and is a valid room message", (types) => {
    const taar = firstEvent(types, "taar");
    if (taar === null) return;
    const alert = alertFor("a1", taar);
    expect(alert).toEqual({ type: "alert", id: "a1", event: "taar", stage: taar.stage });
    expect(ClientMessageSchema.safeParse(alert).success).toBe(true);
  });
  test.prop([runs], { numRuns: 200 })("a keen alert is stage 5 whatever the verdict stage was", (types) => {
    const keen = firstEvent(types, "keen");
    if (keen === null) return;
    expect(alertFor("a1", keen)).toEqual({ type: "alert", id: "a1", event: "keen", stage: 5 });
  });
  test("the generator reaches a taar below stage 3 (fixed example: four stage 1 and 2 signals, risk only)", () => {
    const taar = firstEvent(["AUTHORITY_CLAIM", "ACCUSATION", "VERIFICATION_PRETEXT", "EMOTIONAL_LEVER"], "taar");
    expect(taar?.stage).toBe(2);
    expect(alertFor("a1", taar as EngineEvent)).toMatchObject({ stage: 2 });
  });
});
