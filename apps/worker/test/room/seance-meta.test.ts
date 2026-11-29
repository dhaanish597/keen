import { ServerMessageSchema } from "@keen/engine/switchboard";
import { describe, expect, it } from "vitest";
import { Harness, META, SID, T0, se, sends, sock, tg, utter } from "../switchboard/room/helpers.ts";
function live(): Harness {
  const h = new Harness();
  h.init([tg(1), se(2), se(3)]);
  h.connect(sock("st1", "station"));
  return h;
}
type Snap = { type: string; seance?: unknown; guardians: unknown[] };
const snapOf = (h: Harness, socketId: string, effects: readonly unknown[]): Snap => {
  void h;
  return (sends(effects as never, { socket: socketId }) as Snap[]).find((m) => m.type === "snapshot") as Snap;
};
describe("guardian snapshot carries the séance meta (seance-view R3.1)", () => {
  it("a guardian snapshot has nickname, mode, its own gid and the expiry", () => {
    const h = live();
    const snap = snapOf(h, "g2", h.connect(sock("g2", "guardian", se(2).gid)));
    expect(snap.seance).toEqual({ nickname: "Amma", mode: "live", gid: se(2).gid, expiresAt: T0 + 3_600_000 });
  });
  it("each guardian sees its own gid, and the snapshot parses with the shared schema", () => {
    const h = live();
    const a = snapOf(h, "g2", h.connect(sock("g2", "guardian", se(2).gid)));
    const b = snapOf(h, "g3", h.connect(sock("g3", "guardian", se(3).gid)));
    expect((a.seance as { gid: string }).gid).toBe(se(2).gid);
    expect((b.seance as { gid: string }).gid).toBe(se(3).gid);
    expect(ServerMessageSchema.safeParse(a).success).toBe(true);
  });
  it("a station snapshot has no seance field", () => {
    const h = live();
    const snap = snapOf(h, "st2", h.connect(sock("st2", "station")));
    expect("seance" in snap).toBe(false);
  });
  it("a demo room reports mode demo", () => {
    const h = new Harness();
    h.init([{ gid: se(2).gid, kind: "demo", chatId: null, lang: "en" }], { mode: "demo", stationId: null, nickname: "Demo" });
    h.connect(sock("st1", "station"));
    const snap = snapOf(h, "g2", h.connect(sock("g2", "guardian", se(2).gid)));
    expect(snap.seance).toMatchObject({ mode: "demo", nickname: "Demo" });
  });
  it("a guardian snapshot lists the family by gid and channel, with no chat ID", () => {
    const h = live();
    const effects = h.connect(sock("g2", "guardian", se(2).gid));
    const snap = snapOf(h, "g2", effects);
    expect(snap.guardians).toEqual([
      { gid: tg(1).gid, channel: "telegram", reachable: true },
      { gid: se(2).gid, channel: "seance", reachable: true },
      { gid: se(3).gid, channel: "seance", reachable: false },
    ]);
    expect(JSON.stringify(effects)).not.toContain("1001");
  });
});
describe("presence reaches guardian sockets (seance-view R3.1)", () => {
  it("a join is sent to the station and to every open guardian socket, with no chat ID", () => {
    const h = live();
    h.connect(sock("g2", "guardian", se(2).gid));
    const effects = h.connect(sock("g3", "guardian", se(3).gid));
    const joined = { type: "presence", gid: se(3).gid, channel: "seance", state: "joined" };
    expect(sends(effects, "station")).toContainEqual(joined);
    expect(sends(effects, { gid: se(2).gid })).toContainEqual(joined);
    expect(sends(effects, { gid: tg(1).gid })).toEqual([]);
    expect(JSON.stringify(effects.filter((e) => e.kind === "send"))).not.toContain("1001");
  });
  it("left, paired and unpaired reach the guardians that still have a socket", () => {
    const h = live();
    h.connect(sock("g2", "guardian", se(2).gid));
    h.connect(sock("g3", "guardian", se(3).gid));
    expect(sends(h.disconnect("g3"), { gid: se(2).gid })).toEqual([{ type: "presence", gid: se(3).gid, channel: "seance", state: "left" }]);
    expect(sends(h.step({ kind: "add_guardian", guardian: se(4) }), { gid: se(2).gid })).toEqual([
      { type: "presence", gid: se(4).gid, channel: "seance", state: "paired" },
    ]);
    const removed = h.step({ kind: "remove_guardian", gid: tg(1).gid });
    expect(sends(removed, { gid: se(2).gid })).toEqual([{ type: "presence", gid: tg(1).gid, channel: "telegram", state: "unpaired" }]);
  });
  it("a removed guardian is not told about its own removal over presence", () => {
    const h = live();
    h.connect(sock("g2", "guardian", se(2).gid));
    expect(sends(h.step({ kind: "remove_guardian", gid: se(2).gid }), { gid: se(2).gid })).toEqual([]);
  });
  it("the joining guardian hears its own join once per socket", () => {
    const h = live();
    h.connect(sock("g2", "guardian", se(2).gid));
    const effects = h.connect(sock("g2b", "guardian", se(2).gid));
    expect(sends(effects, { gid: se(2).gid }).filter((m) => (m as { type: string }).type === "presence")).toHaveLength(1);
  });
});
describe("isLive (seance-view R3.2)", () => {
  it("is true only for the current session before it expires", () => {
    const h = live();
    h.step({ kind: "is_live", sessionId: SID });
    expect(h.reply).toEqual({ kind: "is_live", value: true });
    h.step({ kind: "is_live", sessionId: "other-sess-aaaaaa" });
    expect(h.reply).toEqual({ kind: "is_live", value: false });
    h.at(3_600_000 + 1);
    h.step({ kind: "is_live", sessionId: SID });
    expect(h.reply).toEqual({ kind: "is_live", value: false });
  });
  it("answers false with no session and changes nothing", () => {
    const h = new Harness();
    const effects = h.step({ kind: "is_live", sessionId: SID });
    expect(h.reply).toEqual({ kind: "is_live", value: false });
    expect(effects).toEqual([]);
    expect(h.state).toBeNull();
  });
  it("has no effect on a live room: same state, no effects, no alarm", () => {
    const h = live();
    h.send("st1", utter("u1", "hello"));
    const before = JSON.stringify(h.state);
    expect(h.step({ kind: "is_live", sessionId: SID })).toEqual([]);
    expect(JSON.stringify(h.state)).toBe(before);
  });
  it("keeps META in sync with the harness", () => {
    expect(META.sessionId).toBe(SID);
  });
});
