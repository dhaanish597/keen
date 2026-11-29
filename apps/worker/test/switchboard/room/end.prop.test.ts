import { describe, expect, it } from "vitest";
import { Harness, META, SID, T0, se, sends, sock, tg } from "./helpers.ts";
import { arrayOf, forAll, shrinkArray } from "../helpers/prop.ts";
function live(guardians = [tg(1), se(2)]): Harness {
  const h = new Harness();
  h.init(guardians);
  h.connect(sock("st1", "station"));
  return h;
}
const kinds = (effects: readonly { kind: string }[]): string[] => effects.map((e) => e.kind);
describe("end, replace and expiry (R15.1)", () => {
  it("end_session sends session_ended station to everyone, closes with 1000, clears the alarm and deletes all", () => {
    const h = live();
    h.connect(sock("g2", "guardian", se(2).gid));
    const effects = h.send("st1", { type: "end_session", id: "e1" });
    expect(sends(effects, "all")).toEqual([{ type: "session_ended", reason: "station" }]);
    expect(effects.filter((e) => e.kind === "close")).toEqual([{ kind: "close", to: "all", code: 1000 }]);
    expect(effects.at(-1)).toEqual({ kind: "delete_all" });
    expect(effects.some((e) => e.kind === "set_alarm")).toBe(false); // delete_all stops the alarm too
    expect(h.state).toBeNull();
    expect(h.alarmAt).toBeNull();
  });
  it("a replacing init ends the old session with reason replaced, wipes, then starts the new one", () => {
    const h = live();
    const effects = h.init([tg(1)], { sessionId: "sess-bbbbbbbbbbbb" });
    expect(sends(effects, "all")).toEqual([{ type: "session_ended", reason: "replaced" }]);
    expect(kinds(effects).indexOf("delete_all")).toBeGreaterThan(-1);
    expect(kinds(effects).indexOf("set_alarm")).toBeGreaterThan(kinds(effects).indexOf("delete_all"));
    expect(h.state?.meta.sessionId).toBe("sess-bbbbbbbbbbbb");
    expect(h.state?.transcript).toEqual([]);
    expect(h.alarmAt).toBe(T0 + 3_600_000);
  });
  it("the alarm at expiresAt ends the session with reason expired; an earlier alarm does not", () => {
    const h = live();
    h.at(3_599_999);
    expect(sends(h.alarm(), "all")).toEqual([]);
    expect(h.state).not.toBeNull();
    h.at(3_600_000);
    const effects = h.alarm();
    expect(sends(effects, "all")).toEqual([{ type: "session_ended", reason: "expired" }]);
    expect(effects).toContainEqual({ kind: "delete_all" });
    expect(h.state).toBeNull();
  });
  it("an empty room ignores an alarm and keeps rejecting everything (R15.2)", () => {
    const h = new Harness();
    expect(h.alarm()).toEqual([]);
    h.step({ kind: "add_guardian", guardian: tg(1) });
    h.step({ kind: "remove_guardian", gid: tg(1).gid });
    expect(h.last).toEqual([]);
    expect(h.state).toBeNull();
  });
});
type Ender = "end" | "replace" | "expire";
describe("P18 · R2.4, R7.2, R15.1, R15.2 nothing works for an ended session", () => {
  it("after end_session, a replacing init or the alarm, every connect, hangup and message for the old session is rejected", async () => {
    await forAll("P18 reducer", (rng) => ({
      ender: rng.pick(["end", "replace", "expire"] as const),
      warm: arrayOf(rng, 0, 8, (r) => r.pick(["cross", "utter", "connect", "verdict"] as const)),
      probes: arrayOf(rng, 1, 6, (r) => r.pick(["connect_g", "connect_s", "hangup", "message_s", "message_g", "live"] as const)),
    }), ({ ender, warm, probes }: { ender: Ender; warm: string[]; probes: string[] }) => {
      const h = live();
      h.connect(sock("g2", "guardian", se(2).gid));
      for (const w of warm) {
        if (w === "cross") h.alert(3);
        else if (w === "utter") h.send("st1", { type: "utterance", id: `u${h.now}`, t: 0, text: "hi" });
        else if (w === "connect") h.connect(sock(`x${h.sockets.length}-${h.now}`, "guardian", se(2).gid));
        else h.send("st1", { type: "verdict", id: "v", verdict: { stage: 1, risk: 1, cutIn: false, keen: false, explanation: ["explain.none"], signalTypes: [] } });
      }
      const staleStation = h.sockets.find((s) => s.id === "st1") as ReturnType<typeof sock>;
      const staleGuardian = h.sockets.find((s) => s.id === "g2") as ReturnType<typeof sock>;
      if (ender === "end") h.send("st1", { type: "end_session", id: "e" });
      else if (ender === "replace") h.init([tg(1)], { sessionId: "sess-bbbbbbbbbbbb" });
      else { h.now = META.expiresAt; h.alarm(); }
      for (const probe of probes) {
        if (probe === "connect_g" || probe === "connect_s") {
          const socket = probe === "connect_g" ? sock(`n${probes.indexOf(probe)}`, "guardian", se(2).gid, SID) : sock("ns", "station", null, SID);
          const effects = h.step({ kind: "connect", socket });
          expect(effects.map((e) => e.kind), probe).toEqual(["close"]);
        } else if (probe === "hangup") {
          const effects = h.step({ kind: "telegram_hangup", sessionId: SID, gid: tg(1).gid, chatId: 1001 });
          expect(effects).toEqual([]);
          expect(h.reply).toEqual({ kind: "hangup", result: "expired" });
        } else if (probe === "message_s" || probe === "message_g") {
          const socket = probe === "message_s" ? staleStation : staleGuardian;
          const effects = h.step({ kind: "message", socket, raw: JSON.stringify({ type: probe === "message_s" ? "end_session" : "hangup_request", id: "x" }) });
          expect(effects.every((e) => e.kind === "close" && e.code === 4010), probe).toBe(true);
        } else {
          h.step({ kind: "live_for", gid: se(2).gid });
          expect(h.reply).toEqual({ kind: "live_for", value: null });
        }
        if (ender !== "replace") expect(h.state).toBeNull();
      }
    }, { runs: 150, shrink: (v) => [...shrinkArray(v.warm).map((warm) => ({ ...v, warm })), ...shrinkArray(v.probes).filter((p) => p.length > 0).map((probes) => ({ ...v, probes }))] });
  });
});
