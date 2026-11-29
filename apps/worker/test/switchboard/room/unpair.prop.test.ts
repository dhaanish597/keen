import { describe, expect, it } from "vitest";
import { Harness, T0, se, sock, tg } from "./helpers.ts";
import type { Effect, GuardianSeed } from "../../../src/room/state.ts";
import { type Rng, arrayOf, forAll, shrinkArray } from "../helpers/prop.ts";
type Op =
  | { op: "add"; tg: boolean } | { op: "remove"; i: number } | { op: "init" } | { op: "connect"; i: number }
  | { op: "cross"; stage: 3 | 4 | 5 } | { op: "tick"; ms: number } | { op: "alarm" } | { op: "result"; i: number }
  | { op: "live"; i: number } | { op: "ghost" };
function genOp(rng: Rng): Op {
  const k = rng.int(0, 13);
  if (k <= 1) return { op: "add", tg: rng.bool() };
  if (k <= 3) return { op: "remove", i: rng.int(0, 5) };
  if (k === 4) return { op: "init" };
  if (k <= 6) return { op: "connect", i: rng.int(0, 5) };
  if (k <= 8) return { op: "cross", stage: rng.pick([3, 4, 5] as const) };
  if (k === 9) return { op: "tick", ms: rng.pick([100, 20_000, 60_000]) };
  if (k === 10) return { op: "alarm" };
  if (k === 11) return { op: "result", i: rng.int(0, 5) };
  return rng.bool() ? { op: "live", i: rng.int(0, 5) } : { op: "ghost" };
}
const targets = (e: Effect): string[] => {
  if (e.kind === "telegram_taar") return [e.gid];
  if (e.kind === "send" && typeof e.to === "object" && "gid" in e.to) return [e.to.gid];
  return [];
};
async function run(ops: readonly Op[]): Promise<void> {
  const h = new Harness();
  const d1: GuardianSeed[] = [tg(1), se(2)]; // the pairing store: what the routes would load
  h.init(d1);
  h.connect(sock("st1", "station"));
  const removed = new Set<string>();
  let counter = 10;
  for (const op of ops) {
    const before = h.effects.length;
    const pick = (i: number): GuardianSeed | undefined => d1[i % Math.max(d1.length, 1)];
    if (op.op === "add" && d1.length < 5) {
      counter += 1;
      const g = op.tg ? tg(counter) : se(counter);
      d1.push(g);
      h.step({ kind: "add_guardian", guardian: g });
    } else if (op.op === "remove" && pick(op.i)) {
      const g = pick(op.i) as GuardianSeed;
      d1.splice(d1.indexOf(g), 1);
      removed.add(g.gid);
      h.step({ kind: "remove_guardian", gid: g.gid });
      h.sockets = h.sockets.filter((s) => s.gid !== g.gid);
    } else if (op.op === "init") {
      h.init([...d1]);
    } else if (op.op === "connect" && pick(op.i) && !h.sockets.some((s) => s.id === `s-${(pick(op.i) as GuardianSeed).gid}`)) {
      const g = pick(op.i) as GuardianSeed;
      h.connect(sock(`s-${g.gid}`, "guardian", g.gid));
    } else if (op.op === "ghost" && removed.size > 0) {
      const gid = [...removed][0] as string;
      h.connect(sock(`ghost-${h.now}`, "guardian", gid));
    } else if (op.op === "cross") h.alert(op.stage);
    else if (op.op === "tick") h.now += op.ms;
    else if (op.op === "alarm" && h.alarmAt !== null) { h.now = Math.max(h.now, h.alarmAt); h.alarm(); }
    else if (op.op === "result" && pick(op.i)) {
      const g = pick(op.i) as GuardianSeed;
      const id = h.state?.guardians.find((x) => x.gid === g.gid)?.lastAlertId;
      if (id) h.step({ kind: "telegram_result", gid: g.gid, alertId: id, ok: true });
    } else if (op.op === "live") {
      const gid = [...removed, ...d1.map((g) => g.gid)][op.i % (removed.size + d1.length)];
      if (gid !== undefined) {
        h.step({ kind: "live_for", gid });
        if (removed.has(gid)) expect(h.reply).toEqual({ kind: "live_for", value: null });
      }
    }
    for (const e of h.effects.slice(before)) {
      for (const gid of targets(e)) expect(removed.has(gid), `effect ${JSON.stringify(e)} names an unpaired guardian`).toBe(false);
    }
  }
}
describe("P28 · R6.3, R6.4 an unpaired guardian never receives a taar", () => {
  it("no send, telegram_taar or live_for answer targets a gid after its row was deleted", async () => {
    await forAll("P28", (rng) => arrayOf(rng, 1, 50, genOp), run, { runs: 250, shrink: shrinkArray });
  });
  it("fixed regression: remove during a call, then a crossing and a late connect", async () => {
    await run([{ op: "cross", stage: 3 }, { op: "remove", i: 0 }, { op: "tick", ms: 60_000 }, { op: "cross", stage: 5 }, { op: "ghost" }, { op: "alarm" }]);
    expect(T0).toBeGreaterThan(0);
  });
});
