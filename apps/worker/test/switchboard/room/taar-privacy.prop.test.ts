import { describe, expect, it } from "vitest";
import { Harness, se, sock, tg } from "./helpers.ts";
import { type Rng, arrayOf, forAll, shrinkArray } from "../helpers/prop.ts";
type Op = { op: "utter"; marker: boolean; digits: boolean } | { op: "cross"; stage: 3 | 4 | 5 } | { op: "tick"; ms: number }
  | { op: "connect" } | { op: "alarm" } | { op: "verdict" };
const MARKER = "zqxMARKERzqx";
function genOp(rng: Rng): Op {
  const k = rng.int(0, 9);
  if (k <= 3) return { op: "utter", marker: rng.bool(0.8), digits: rng.bool() };
  if (k <= 5) return { op: "cross", stage: rng.pick([3, 4, 5] as const) };
  if (k === 6) return { op: "tick", ms: rng.pick([100, 30_000, 60_000]) };
  if (k === 7) return { op: "connect" };
  return rng.bool() ? { op: "alarm" } : { op: "verdict" };
}
describe("P27 · R11.1 the taar carries no caller text", () => {
  it("no alert message and no telegram_taar effect contains an utterance marker", async () => {
    await forAll("P27", (rng) => arrayOf(rng, 1, 40, genOp), (ops: Op[]) => {
      const h = new Harness();
      h.init([tg(1), se(2)]);
      h.connect(sock("st1", "station"));
      let n = 0;
      for (const op of ops) {
        n += 1;
        if (op.op === "utter") h.send("st1", { type: "utterance", id: `u${n}`, t: n, text: `${op.marker ? MARKER : "plain"} ${op.digits ? "9876543210" : ""} ${MARKER.toLowerCase()}` });
        else if (op.op === "cross") h.alert(op.stage);
        else if (op.op === "tick") h.now += op.ms;
        else if (op.op === "connect" && !h.sockets.some((s) => s.id === "g2")) h.connect(sock("g2", "guardian", se(2).gid));
        else if (op.op === "alarm" && h.alarmAt !== null) { h.now = Math.max(h.now, h.alarmAt); h.alarm(); }
        else if (op.op === "verdict") h.send("st1", { type: "verdict", id: `v${n}`, verdict: { stage: 2, risk: 20, cutIn: false, keen: false, explanation: ["explain.none"], signalTypes: [] } });
      }
      const carriers = h.effects.filter((e) => e.kind === "telegram_taar" || (e.kind === "send" && e.message.type === "alert"));
      for (const e of carriers) {
        const text = JSON.stringify(e).toLowerCase();
        expect(text).not.toContain(MARKER.toLowerCase());
        expect(text).not.toContain("9876543210");
      }
    }, { runs: 200, shrink: shrinkArray });
  });
  it("a telegram_taar effect names only the guardian, chat, alert, stage and language", () => {
    const h = new Harness();
    h.init([tg(1)]);
    h.connect(sock("st1", "station"));
    h.send("st1", { type: "utterance", id: "u1", t: 0, text: MARKER });
    h.alert(4);
    const taar = h.effects.find((e) => e.kind === "telegram_taar");
    expect(Object.keys(taar ?? {}).sort()).toEqual(["alertId", "chatId", "gid", "kind", "lang", "stage"]);
  });
});
