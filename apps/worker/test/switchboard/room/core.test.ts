import { describe, expect, it } from "vitest";
import { ALLOWED } from "../../../src/room/roles.ts";
import { Harness, closes, json, se, sends, sock, tg, utter, verdictOf } from "./helpers.ts";
function live(guardians = [tg(1), se(2)]): Harness {
  const h = new Harness();
  h.init(guardians);
  h.connect(sock("st1", "station"));
  return h;
}
describe("role table (R9.1)", () => {
  it("station: utterance, verdict, alert, ack, end_session; guardian: hangup_request, ack", () => {
    expect([...ALLOWED.station].sort()).toEqual(["ack", "alert", "end_session", "utterance", "verdict"]);
    expect([...ALLOWED.guardian].sort()).toEqual(["ack", "hangup_request"]);
  });
  it("a message of the wrong role gets an error reply and is dropped", () => {
    const h = live();
    h.connect(sock("g2", "guardian", se(2).gid));
    expect(sends(h.send("g2", utter("u1", "hello")), { socket: "g2" })).toEqual([{ type: "error", code: "not_allowed" }]);
    expect(sends(h.send("st1", { type: "hangup_request", id: "h1" }), { socket: "st1" })).toEqual([{ type: "error", code: "not_allowed" }]);
    expect(h.state?.transcript).toHaveLength(0);
  });
});
describe("utterances (R9.4)", () => {
  it("re-redacts the text before storing and before sending to guardians", () => {
    const h = live();
    h.connect(sock("g2", "guardian", se(2).gid));
    const effects = h.send("st1", utter("u1", "call me on 9876543210 or mail a.b@example.com"));
    const [sent] = sends(effects, { gid: se(2).gid }) as { text: string }[];
    expect(sent?.text).toBe("call me on [NUM] or mail [EMAIL]");
    expect(h.state?.transcript[0]?.text).toBe("call me on [NUM] or mail [EMAIL]");
    expect(JSON.stringify(effects)).not.toContain("9876543210");
  });
  it("keeps the latest 50 utterances only", () => {
    const h = live();
    for (let i = 0; i < 60; i += 1) h.send("st1", utter(`u${i}`, `line ${i}`, i));
    expect(h.state?.transcript).toHaveLength(50);
    expect(h.state?.transcript[0]?.id).toBe("u10");
    expect(h.state?.transcript[49]?.id).toBe("u59");
  });
  it("sends an utterance to every guardian with a reachable séance socket, not to Telegram-only ones", () => {
    const h = live();
    h.connect(sock("g2", "guardian", se(2).gid));
    const effects = h.send("st1", utter("u1", "hello"));
    expect(sends(effects, { gid: se(2).gid })).toHaveLength(1);
    expect(sends(effects, { gid: tg(1).gid })).toHaveLength(0);
  });
});
describe("snapshot and presence (R8.5, R9.5)", () => {
  it("a guardian gets the latest verdict and utterances; the station gets guardians and reachability", () => {
    const h = live();
    h.send("st1", utter("u1", "hello"));
    h.send("st1", { type: "verdict", id: "v1", verdict: verdictOf(2, 30) });
    const effects = h.connect(sock("g2", "guardian", se(2).gid));
    const [snap] = sends(effects, { socket: "g2" }) as { type: string; verdict: unknown; utterances: unknown[]; guardians: unknown[] }[];
    expect(snap?.type).toBe("snapshot");
    expect(snap?.verdict).toEqual(verdictOf(2, 30));
    expect(snap?.utterances).toHaveLength(1);
    // seance-view R6.1 (D59): a guardian also gets the family list (gid, channel, reachable), for the jack lamps.
    expect(snap?.guardians).toEqual([
      { gid: tg(1).gid, channel: "telegram", reachable: true },
      { gid: se(2).gid, channel: "seance", reachable: true },
    ]);
    const reconnect = h.connect(sock("st2", "station"));
    const [stationSnap] = sends(reconnect, { socket: "st2" }) as { utterances: unknown[]; guardians: unknown[]; notified: boolean }[];
    expect(stationSnap?.utterances).toEqual([]);
    expect(stationSnap?.notified).toBe(false);
    expect(stationSnap?.guardians).toEqual([
      { gid: tg(1).gid, channel: "telegram", reachable: true },
      { gid: se(2).gid, channel: "seance", reachable: true },
    ]);
  });
  it("a séance guardian with no socket is listed as not reachable", () => {
    const h = live();
    const [snap] = sends(h.connect(sock("st2", "station")), { socket: "st2" }) as { guardians: { gid: string; reachable: boolean }[] }[];
    expect(snap?.guardians.find((g) => g.gid === se(2).gid)?.reachable).toBe(false);
  });
  it("presence: joined on connect, left on the last disconnect, paired on add, unpaired on remove", () => {
    const h = live();
    expect(sends(h.connect(sock("g2", "guardian", se(2).gid)), "station")).toEqual([
      { type: "presence", gid: se(2).gid, channel: "seance", state: "joined" },
    ]);
    h.connect(sock("g2b", "guardian", se(2).gid));
    expect(sends(h.disconnect("g2"), "station")).toEqual([]);
    expect(sends(h.disconnect("g2b"), "station")).toEqual([{ type: "presence", gid: se(2).gid, channel: "seance", state: "left" }]);
    expect(sends(h.step({ kind: "add_guardian", guardian: se(3) }), "station")).toEqual([
      { type: "presence", gid: se(3).gid, channel: "seance", state: "paired" },
    ]);
    expect(sends(h.step({ kind: "remove_guardian", gid: tg(1).gid }), "station")).toEqual([
      { type: "presence", gid: tg(1).gid, channel: "telegram", state: "unpaired" },
    ]);
    expect(h.state?.guardians.map((g) => g.gid)).toEqual([se(2).gid, se(3).gid]);
  });
  it("add_guardian ignores a duplicate gid and a sixth guardian; remove of an unknown gid does nothing", () => {
    const h = live([tg(1), tg(2), tg(3), tg(4), tg(5)]);
    expect(h.step({ kind: "add_guardian", guardian: tg(6) })).toEqual([]);
    expect(h.step({ kind: "add_guardian", guardian: tg(1) })).toEqual([]);
    expect(h.step({ kind: "remove_guardian", gid: "nope00000000" })).toEqual([]);
    expect(h.state?.guardians).toHaveLength(5);
  });
  it("remove_guardian closes that guardian's sockets with 4003", () => {
    const h = live();
    h.connect(sock("g2", "guardian", se(2).gid));
    const effects = h.step({ kind: "remove_guardian", gid: se(2).gid });
    expect(closes(effects)).toEqual([{ to: { gid: se(2).gid }, code: 4003 }]);
  });
});
describe("connections (R8.4)", () => {
  it("a second station socket closes the older one with 4001", () => {
    const h = live();
    const effects = h.connect(sock("st2", "station"));
    expect(closes(effects)).toEqual([{ to: { socket: "st1" }, code: 4001 }]);
  });
  it("rejects a guardian that is not in the room (4003), a stale session (4010) and an empty room (4010)", () => {
    const h = live();
    expect(closes(h.connect(sock("gx", "guardian", "stranger0000")))).toEqual([{ to: { socket: "gx" }, code: 4003 }]);
    expect(closes(h.connect(sock("gy", "guardian", se(2).gid, "sess-old-0000000")))).toEqual([{ to: { socket: "gy" }, code: 4010 }]);
    const empty = new Harness();
    expect(closes(empty.connect(sock("s", "station")))).toEqual([{ to: { socket: "s" }, code: 4010 }]);
  });
  it("a Telegram guardian may also open the séance: the gid is in the room", () => {
    const h = live();
    const effects = h.connect(sock("gt", "guardian", tg(1).gid));
    expect(closes(effects)).toEqual([]);
    expect(sends(effects, "station")).toHaveLength(1);
  });
});
describe("invalid messages and rate limits (R9.3)", () => {
  it("replies error and drops bad JSON, unknown shapes and 4 KB-plus messages", () => {
    const h = live();
    expect(sends(h.send("st1", "{not json"), { socket: "st1" })).toEqual([{ type: "error", code: "bad_message" }]);
    expect(sends(h.send("st1", { type: "nope" }), { socket: "st1" })).toEqual([{ type: "error", code: "bad_message" }]);
    expect(sends(h.send("st1", json({ type: "utterance", id: "u", t: 0, text: "x".repeat(5000) })), { socket: "st1" })).toEqual([{ type: "error", code: "too_large" }]);
    expect(h.state?.transcript).toHaveLength(0);
  });
  it("closes with 1008 after 10 invalid messages", () => {
    const h = live();
    for (let i = 0; i < 9; i += 1) expect(closes(h.send("st1", "nope"))).toEqual([]);
    expect(closes(h.send("st1", "nope"))).toEqual([{ to: { socket: "st1" }, code: 1008 }]);
  });
  it("closes with 1008 on the 121st message inside one minute, and the window resets after 60 s", () => {
    const h = live();
    for (let i = 0; i < 120; i += 1) expect(closes(h.send("st1", utter(`u${i}`, "x", i)))).toEqual([]);
    expect(closes(h.send("st1", utter("u121", "x")))).toEqual([{ to: { socket: "st1" }, code: 1008 }]);
    const fresh = live();
    for (let i = 0; i < 120; i += 1) fresh.send("st1", utter(`u${i}`, "x", i));
    fresh.at(60_001);
    expect(closes(fresh.send("st1", utter("later", "x")))).toEqual([]);
  });
  it("verdicts and utterances carry no alert rate limit", () => {
    const h = live();
    for (let i = 0; i < 50; i += 1) h.send("st1", { type: "verdict", id: `v${i}`, verdict: verdictOf(1, 10) });
    expect(h.state?.verdict).toEqual(verdictOf(1, 10));
  });
});
