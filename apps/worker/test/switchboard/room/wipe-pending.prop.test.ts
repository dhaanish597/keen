import { describe, expect, it } from "vitest";
import { Harness, se, sock } from "./helpers.ts";
import { arrayOf, forAll, shrinkArray } from "../helpers/prop.ts";
type Probe = "connect_g" | "connect_s" | "message" | "live" | "alarm";
type Case = Readonly<{ failures: number; probes: Probe[]; ender: "end" | "expire" }>;
const MIN = 60_000;
function run({ failures, probes, ender }: Case): void {
  const h = new Harness();
  h.init([se(1)]);
  h.connect(sock("st1", "station"));
  h.send("st1", { type: "utterance", id: "u1", t: 1, text: "hello there" });
  const stale = h.sockets.find((s) => s.id === "st1") as ReturnType<typeof sock>;
  h.deleteFails = failures;
  h.at(10 * MIN);
  if (ender === "end") h.send("st1", { type: "end_session", id: "e1" });
  else { h.now = h.meta.expiresAt; h.alarm(); }
  for (const [i, probe] of probes.entries()) {
    h.now += 1000;
    if (probe === "alarm") {
      h.now += MIN;
      h.alarm();
    } else if (probe === "live") {
      h.step({ kind: "live_for", gid: se(1).gid });
      expect(h.reply).toEqual({ kind: "live_for", value: null });
    } else if (probe === "message") {
      const effects = h.step({ kind: "message", socket: stale, raw: JSON.stringify({ type: "utterance", id: `m${i}`, t: 1, text: "again" }) });
      expect(effects.every((e) => e.kind === "close")).toBe(true);
    } else {
      const socket = probe === "connect_g" ? sock(`g${i}`, "guardian", se(1).gid) : sock(`s${i}`, "station");
      const effects = h.connect(socket);
      expect(effects.map((e) => e.kind)).toEqual(["close"]); // never a snapshot
    }
    expect(h.state === null || h.wipePending === false).toBe(true); // an ended room never holds a session
    if (h.wipePending) expect(h.alarmAt).not.toBeNull(); // a retry is always armed
  }
}
describe("P18b · R15.1, R15.2 a failed delete never brings the ended session back", () => {
  it("rejects every connect, message and RPC until a delete succeeds, and always keeps a retry armed", async () => {
    await forAll("P18b reducer", (rng): Case => ({
      failures: rng.int(1, 4),
      ender: rng.pick(["end", "expire"] as const),
      probes: arrayOf(rng, 1, 10, (r) => r.pick(["connect_g", "connect_s", "message", "live", "alarm"] as const)),
    }), run, { runs: 200, shrink: (v) => shrinkArray(v.probes).filter((p) => p.length > 0).map((probes) => ({ ...v, probes })) });
  });
  it("regression: one failed delete, then a guardian reconnect, is refused (M3)", () => {
    run({ failures: 1, ender: "end", probes: ["connect_g", "alarm", "connect_g"] });
  });
});
