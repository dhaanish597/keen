import { describe, expect, it } from "vitest";
import { Harness, T0, se, sock, tg } from "./helpers.ts";
import { type Rng, arrayOf, forAll, shrinkArray } from "../helpers/prop.ts";
type Op =
  | { op: "tick"; ms: number }
  | { op: "cross"; stage: 0 | 1 | 2 | 3 | 4 | 5 }
  | { op: "connect"; g: number }
  | { op: "disconnect"; g: number }
  | { op: "alarm" }
  | { op: "result"; g: number; ok: boolean }
  | { op: "add"; g: number }
  | { op: "remove"; g: number };
const GUARDS = [tg(1), se(2), tg(3), se(4)];
function genOp(rng: Rng): Op {
  const k = rng.int(0, 11);
  if (k <= 2) return { op: "tick", ms: rng.pick([1, 50, 999, 10_000, 30_000, 59_999, 60_000, 61_000]) };
  if (k <= 5) return { op: "cross", stage: rng.pick([0, 1, 2, 3, 4, 5] as const) };
  if (k === 6) return { op: "connect", g: rng.int(0, 3) };
  if (k === 7) return { op: "disconnect", g: rng.int(0, 3) };
  if (k === 8) return { op: "alarm" };
  if (k === 9) return { op: "result", g: rng.int(0, 3), ok: rng.bool() };
  return rng.bool() ? { op: "add", g: rng.int(0, 3) } : { op: "remove", g: rng.int(0, 3) };
}
let fresher = 10;
function play(h: Harness, op: Op): void {
  const guardians = h.state?.guardians ?? [];
  const target = guardians.length === 0 || op.op === "tick" || op.op === "cross" || op.op === "alarm" ? undefined : guardians[op.g % guardians.length];
  if (op.op === "tick") h.now += op.ms;
  else if (op.op === "cross") h.alert(op.stage);
  else if (op.op === "alarm") {
    if (h.alarmAt === null) return;
    h.now = Math.max(h.now, h.alarmAt);
    h.alarm();
  } else if (op.op === "add") {
    // A new pairing is a new guardian with a new gid, as in D1.
    fresher += 1;
    h.step({ kind: "add_guardian", guardian: op.g % 2 === 0 ? tg(fresher) : se(fresher) });
  } else if (target === undefined) return;
  else if (op.op === "connect" && !h.sockets.some((s) => s.id === `s-${target.gid}`)) h.connect(sock(`s-${target.gid}`, "guardian", target.gid));
  else if (op.op === "disconnect" && h.sockets.some((s) => s.id === `s-${target.gid}`)) h.disconnect(`s-${target.gid}`);
  else if (op.op === "result" && target.lastAlertId) h.step({ kind: "telegram_result", gid: target.gid, alertId: target.lastAlertId, ok: op.ok });
  else if (op.op === "remove") {
    h.step({ kind: "remove_guardian", gid: target.gid });
    h.sockets = h.sockets.filter((s) => s.gid !== target.gid);
  }
}
function fresh(): Harness {
  const h = new Harness();
  h.init([GUARDS[0] as never, GUARDS[1] as never]);
  h.connect(sock("st1", "station"));
  return h;
}
describe("P17 · R10.1 to R10.5 one alert per guardian per 60 seconds", () => {
  it("consecutive alerts to one guardian are at least 60,000 ms apart, across reloads, reconnects and guardian changes", async () => {
    await forAll("P17 spacing", (rng) => arrayOf(rng, 1, 60, genOp), (ops) => {
      const h = fresh();
      for (const op of ops) play(h, op);
      for (const gid of new Set(h.alertLog.map((a) => a.gid))) {
        const times = h.alertsFor(gid).map((a) => a.at);
        for (let i = 1; i < times.length; i += 1) {
          expect((times[i] as number) - (times[i - 1] as number), `gap for ${gid}`).toBeGreaterThanOrEqual(60_000);
        }
      }
    }, { runs: 300, shrink: shrinkArray });
  });
  it("a burst of N crossings inside [τ, τ + 60 s) gives exactly one alert in that window", async () => {
    await forAll("P17 burst", (rng) => ({
      tau: rng.int(0, 5_000_000),
      gaps: arrayOf(rng, 0, 12, () => rng.int(0, 9_000)),
      stages: arrayOf(rng, 1, 13, (r) => r.pick([0, 1, 2, 3, 4, 5] as const)),
      lateAlarm: rng.bool(),
    }), ({ tau, gaps, stages, lateAlarm }) => {
      const h = fresh();
      h.now = T0 + tau;
      const start = h.now;
      let offset = 0;
      stages.forEach((stage, i) => {
        offset = Math.min(offset + (gaps[i - 1] ?? 0), 59_999);
        h.now = start + offset;
        h.alert(stage);
      });
      if (lateAlarm) {
        h.now = start + 59_999;
        h.alarm();
      }
      const inWindow = h.alertsFor(GUARDS[0]?.gid as string).filter((a) => a.at >= start && a.at < start + 60_000);
      expect(inWindow).toHaveLength(1);
    }, { runs: 200, shrink: (v) => shrinkArray(v.stages).map((s) => ({ ...v, stages: s })).filter((x) => x.stages.length > 0) });
  });
  it("fixed regression: crossings at 0 s, 30 s and 59.999 s alert once, then once more at 60 s with the highest stage", () => {
    const h = fresh();
    h.alert(3);
    h.at(30_000);
    h.alert(4);
    h.at(59_999);
    h.alert(5);
    expect(h.alertsFor(GUARDS[0]?.gid as string)).toHaveLength(1);
    h.at(60_000);
    h.alarm();
    expect(h.alertsFor(GUARDS[0]?.gid as string).map((a) => a.stage)).toEqual([3, 5]);
  });
  it("survives a state reload between every step (the harness serialises state each time)", () => {
    const h = fresh();
    h.alert(3);
    expect(JSON.parse(JSON.stringify(h.state))).toEqual(h.state);
  });
});
