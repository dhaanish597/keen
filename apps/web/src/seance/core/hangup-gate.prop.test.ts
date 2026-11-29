import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  HANGUP_COOLDOWN_MS, IDLE_GATE, hangupAck, hangupTick, pressHangup, restoreGate, type HangupGate,
} from "./hangup-gate.ts";
type Op =
  | { op: "press"; dt: number; from: "main" | "keen" }
  | { op: "open"; dt: number } | { op: "close"; dt: number }
  | { op: "ack"; dt: number; good: boolean } | { op: "tick"; dt: number } | { op: "reload"; dt: number };
const dt = fc.oneof(fc.integer({ min: 0, max: 400 }), fc.integer({ min: 0, max: 12_000 }), fc.constantFrom(0, 9_999, 10_000, 10_001));
const ops: fc.Arbitrary<readonly Op[]> = fc.array(
  fc.oneof(
    fc.record({ op: fc.constant("press" as const), dt, from: fc.constantFrom("main" as const, "keen" as const) }),
    fc.record({ op: fc.constant("open" as const), dt }), fc.record({ op: fc.constant("close" as const), dt }),
    fc.record({ op: fc.constant("ack" as const), dt, good: fc.boolean() }),
    fc.record({ op: fc.constant("tick" as const), dt }), fc.record({ op: fc.constant("reload" as const), dt }),
  ),
  { maxLength: 80 },
);
type Run = { sends: number[]; sendsWhileClosed: number; missed: number };
function simulate(list: readonly Op[], startOpen: boolean): Run {
  let gate: HangupGate = IDLE_GATE;
  let now = 1_000;
  let open = startOpen;
  let n = 0;
  let lastSend: number | null = null;
  const run: Run = { sends: [], sendsWhileClosed: 0, missed: 0 };
  for (const o of list) {
    now += o.dt;
    if (o.op === "open") open = true;
    else if (o.op === "close") open = false;
    else if (o.op === "tick") gate = hangupTick(gate, now);
    else if (o.op === "ack") gate = hangupAck(gate, o.good && gate.ref !== null ? gate.ref : "nope");
    else if (o.op === "reload") gate = restoreGate(gate.lastSentAt);
    else {
      const free = lastSend === null || now - lastSend >= HANGUP_COOLDOWN_MS;
      const out = pressHangup(gate, now, open, `r${n++}`);
      gate = out.gate;
      if (out.send) {
        run.sends.push(now);
        if (!open) run.sendsWhileClosed += 1;
        lastSend = now;
      } else if (open && free) run.missed += 1;
    }
  }
  return run;
}
describe("P38 · R7.2 to R7.4, R8.1: Hang up now sends at most one request per 10 seconds", () => {
  it("any two sends are at least 10,000 ms apart, across presses from both buttons, flaps and reloads", () => {
    fc.assert(fc.property(ops, fc.boolean(), (list, startOpen) => {
      const { sends } = simulate(list, startOpen);
      for (let i = 1; i < sends.length; i += 1) expect((sends[i] as number) - (sends[i - 1] as number)).toBeGreaterThanOrEqual(HANGUP_COOLDOWN_MS);
    }), { numRuns: 300 });
  });
  it("nothing is sent while the socket is not open", () => {
    fc.assert(fc.property(ops, fc.boolean(), (list, startOpen) => {
      expect(simulate(list, startOpen).sendsWhileClosed).toBe(0);
    }), { numRuns: 300 });
  });
  it("a press while open with no send in the previous 10,000 ms sends exactly one", () => {
    fc.assert(fc.property(ops, fc.boolean(), (list, startOpen) => {
      expect(simulate(list, startOpen).missed).toBe(0);
    }), { numRuns: 300 });
  });
});
