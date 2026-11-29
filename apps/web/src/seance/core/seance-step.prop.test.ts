import { redact } from "@keen/engine";
import { ServerMessageSchema, type ServerMessage } from "@keen/engine/switchboard";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { lineText } from "../test/arbitraries.ts";
import { parseSeanceRoute } from "../route.ts";
import { SeancePersistSchema, persistKey, savePersist, type SeancePersist } from "./persist.ts";
import { SEANCE_LINES_MAX } from "./transcript.ts";
import { Driver, SID, alertMsg, kinds, snapshot, utter, verdictMsg } from "./test-helpers.ts";
const stage = fc.constantFrom(0, 1, 2, 3, 4, 5) as fc.Arbitrary<0 | 1 | 2 | 3 | 4 | 5>;
const alertStage = fc.constantFrom(3, 4, 5) as fc.Arbitrary<3 | 4 | 5>;
const risk = fc.integer({ min: 0, max: 100 });
type Step =
  | { op: "verdict"; stage: 0 | 1 | 2 | 3 | 4 | 5; risk: number } | { op: "snap"; stage: 0 | 1 | 2 | 3 | 4 | 5 | null }
  | { op: "alert"; stage: 3 | 4 | 5; n: number } | { op: "open" } | { op: "drop" } | { op: "tick" } | { op: "reload" };
const steps: fc.Arbitrary<readonly Step[]> = fc.array(fc.oneof(
  fc.record({ op: fc.constant("verdict" as const), stage, risk }),
  fc.record({ op: fc.constant("snap" as const), stage: fc.option(stage, { nil: null }) }),
  fc.record({ op: fc.constant("alert" as const), stage: alertStage, n: fc.integer({ min: 0, max: 5 }) }),
  fc.constant({ op: "open" as const }), fc.constant({ op: "drop" as const }), fc.constant({ op: "tick" as const }), fc.constant({ op: "reload" as const }),
), { maxLength: 60 });
function snapWith(st: 0 | 1 | 2 | 3 | 4 | 5 | null): ServerMessage {
  return st === null ? snapshot() : snapshot({ verdict: { stage: st, risk: 10, cutIn: st >= 3, keen: st === 5, explanation: ["explain.none"], signalTypes: [] } });
}
describe("P39 · R4.2, R3.5: the séance meter never goes down", () => {
  it("displayed stages never fall and always equal the maximum stage seen, across reconnects and reloads", () => {
    fc.assert(fc.property(steps, (list) => {
      let d = new Driver();
      let persisted: SeancePersist | null = null;
      let seen = 0;
      let previous = 0;
      for (const step of list) {
        const before = d.effects.length;
        if (step.op === "verdict") { seen = Math.max(seen, step.stage); d.server(verdictMsg(step.stage, step.risk), 10); }
        else if (step.op === "snap") { seen = Math.max(seen, step.stage ?? 0); d.server(snapWith(step.stage), 10); }
        else if (step.op === "alert") { seen = Math.max(seen, step.stage); d.server(alertMsg(`al${step.n}`, step.stage), 10); }
        else if (step.op === "open") d.open(10);
        else if (step.op === "drop") d.drop(1006, 10);
        else if (step.op === "tick") d.send({ kind: "tick" }, 10);
        else {
          const now = d.now;
          d = new Driver(now);
          d.send({ kind: "restored", snapshot: persisted });
        }
        for (const e of d.effects.slice(before)) if (e.kind === "persist") persisted = e.snapshot;
        expect(d.state.displayedStage).toBe(seen);
        expect(d.state.displayedStage).toBeGreaterThanOrEqual(previous);
        previous = d.state.displayedStage;
      }
    }), { numRuns: 200 });
  });
});
const mark = (i: number): string => `qzmark${i.toString(26).replace(/[0-9]/g, (c) => "abcdefghij"[Number(c)] ?? "a")}`;
type Feed = { kind: "utter" | "snap"; id: string; t: number; text: string }[];
const feeds: fc.Arbitrary<Feed> = fc.array(fc.record({
  kind: fc.constantFrom("utter" as const, "snap" as const), id: fc.stringMatching(/^[a-z0-9]{1,3}$/),
  t: fc.integer({ min: 0, max: 40 }), text: lineText,
}), { maxLength: 120 });
describe("P37 · R5.1, R5.3, R3.6 (reducer part): only redacted text received from the room is shown", () => {
  it("lines are redact(text) of received utterances, unique, ordered and capped, and nothing is stored", () => {
    fc.assert(fc.property(feeds, fc.array(fc.anything(), { maxLength: 6 }), (feed, junk) => {
      const d = new Driver();
      d.open();
      d.server(snapshot());
      const sent: { id: string; text: string }[] = [];
      const store = new Map<string, string>();
      const spy = { setItem: (k: string, v: string) => { store.set(k, v); }, getItem: (k: string) => store.get(k) ?? null, removeItem: (k: string) => { store.delete(k); } } as unknown as Storage;
      for (const [i, f] of feed.entries()) {
        const text = `${mark(i)} ${f.text}`.slice(0, 500);
        sent.push({ id: f.id, text });
        const message = f.kind === "utter" ? utter(f.id, f.t, text)
          : snapshot({ utterances: [{ type: "utterance", id: f.id, t: f.t, text }] });
        for (const e of d.server(message)) if (e.kind === "persist") savePersist(spy, e.snapshot, false);
        for (const j of junk) {
          const parsed = ServerMessageSchema.safeParse(j);
          if (parsed.success) d.server(parsed.data);
        }
      }
      const lines = d.state.lines;
      expect(lines.length).toBeLessThanOrEqual(SEANCE_LINES_MAX);
      expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length);
      for (const line of lines) expect(sent.some((u) => u.id === line.id && redact(u.text) === line.text)).toBe(true);
      for (let i = 1; i < lines.length; i += 1) {
        const [a, b] = [lines[i - 1], lines[i]];
        expect(a !== undefined && b !== undefined && (a.t < b.t || (a.t === b.t && a.seq < b.seq))).toBe(true);
      }
      for (const [key, value] of store) {
        expect(key).toBe(persistKey(SID));
        expect(SeancePersistSchema.safeParse(JSON.parse(value)).success).toBe(true);
        expect(value).not.toContain("qzmark");
      }
      expect(JSON.stringify(d.effects)).not.toContain("qzmark");
    }), { numRuns: 100 });
  });
  it("a verdict or alert never adds a line, and an ended séance holds none", () => {
    fc.assert(fc.property(feeds, (feed) => {
      const d = new Driver();
      d.open();
      d.server(snapshot());
      for (const f of feed) d.server(utter(f.id, f.t, f.text));
      d.server(verdictMsg(5, 90));
      d.server(alertMsg("al5", 5));
      const count = d.state.lines.length;
      d.server({ type: "session_ended", reason: "station" });
      expect(d.state.lines).toEqual([]);
      expect(count).toBe(d.history.at(-3)?.lines.length);
      expect(kinds(d.server(utter("late", 1, "late")))).toEqual([]);
    }), { numRuns: 50 });
  });
});
describe("R1.1, R1.4: any path and fragment parses to a call, standby or invalid, and never throws", () => {
  it("a parsed call carries only a session id and a token of safe characters", () => {
    fc.assert(fc.property(fc.string(), fc.string(), (path, hash) => {
      const route = parseSeanceRoute(path, hash);
      if (route.kind === "call") {
        expect(route.sessionId).toMatch(/^[A-Za-z0-9_-]{16}$/);
        if (route.token !== null) expect(route.token).toMatch(/^[A-Za-z0-9._-]{1,200}$/);
      }
      expect(["call", "standby", "invalid"]).toContain(route.kind);
    }), { numRuns: 300 });
  });
});
