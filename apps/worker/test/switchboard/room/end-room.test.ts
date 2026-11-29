// privacy-audit-independent L10: ending a room from outside (the station is deleted mid-call) runs
// the same end effects as end_session, so the transcript goes now and not at the 60-minute alarm.
import { describe, expect, it } from "vitest";
import { Harness, closes, se, sends, sock, tg, utter } from "./helpers.ts";
function live(): Harness {
  const h = new Harness();
  h.init([tg(1), se(2)]);
  h.connect(sock("st1", "station"));
  h.connect(sock("g2", "guardian", se(2).gid));
  h.send("st1", utter("u1", "hello there"));
  return h;
}
describe("end event (L10)", () => {
  it("tells everyone the session ended, closes every socket and deletes all storage", () => {
    const h = live();
    expect(h.state?.transcript).toHaveLength(1);
    const effects = h.step({ kind: "end" });
    expect(h.state).toBeNull();
    expect(sends(effects, "all")).toEqual([{ type: "session_ended", reason: "station" }]);
    expect(closes(effects)).toEqual([{ to: "all", code: 1000 }]);
    expect(effects.some((e) => e.kind === "delete_all")).toBe(true);
    expect(h.alarmAt).toBeNull();
  });
  it("gives the same effects as the station's own end_session", () => {
    const own = live();
    const viaMessage = own.send("st1", { type: "end_session", id: "e1" }).filter((e) => e.kind !== "socket_stats");
    const outside = live().step({ kind: "end" });
    expect(outside).toEqual(viaMessage);
  });
  it("is a no-op on a room with no session, and twice in a row", () => {
    const h = new Harness();
    expect(h.step({ kind: "end" })).toEqual([]);
    const l = live();
    l.step({ kind: "end" });
    expect(l.step({ kind: "end" })).toEqual([]);
  });
  it("refuses later connections and messages, like any ended room", () => {
    const h = live();
    h.step({ kind: "end" });
    const effects = h.connect(sock("g3", "guardian", se(2).gid));
    expect(closes(effects)).toEqual([{ to: { socket: "g3" }, code: 4010 }]);
    expect(h.state).toBeNull();
  });
});
