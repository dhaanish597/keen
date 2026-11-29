import { describe, expect, it } from "vitest";
import { Harness, SID, T0, se, sends, sock, tg } from "./helpers.ts";
function live(guardians = [tg(1), se(2)]): Harness {
  const h = new Harness();
  h.init(guardians);
  h.connect(sock("st1", "station"));
  return h;
}
const notified = (effects: readonly unknown[]): unknown[] =>
  (effects as { kind: string; to?: unknown; message?: { type: string } }[])
    .filter((e) => e.kind === "send" && e.to === "station" && e.message?.type === "guardian_notified").map((e) => e.message);
const lastAlertId = (h: Harness, gid: string): string => h.state?.guardians.find((g) => g.gid === gid)?.lastAlertId as string;
describe("guardian_notified (R14.1, R14.2)", () => {
  it("fires once when Telegram answers ok, with the alertId and via telegram", () => {
    const h = live([tg(1)]);
    h.alert(3);
    const id = lastAlertId(h, tg(1).gid);
    h.at(500);
    expect(notified(h.step({ kind: "telegram_result", gid: tg(1).gid, alertId: id, ok: true }))).toEqual([
      { type: "guardian_notified", alertId: id, via: "telegram", at: T0 + 500 },
    ]);
    expect(notified(h.step({ kind: "telegram_result", gid: tg(1).gid, alertId: id, ok: true }))).toEqual([]);
    expect(h.state?.notified).toBe(true);
  });
  it("fires on a matching séance ack with via seance, and not again for the same alert", () => {
    const h = live([se(2), tg(1)]);
    h.connect(sock("g2", "guardian", se(2).gid));
    h.alert(3);
    const id = lastAlertId(h, se(2).gid);
    expect(notified(h.send("g2", { type: "ack", id: "k1", ref: id }))).toEqual([
      { type: "guardian_notified", alertId: id, via: "seance", at: T0 },
    ]);
    expect(notified(h.send("g2", { type: "ack", id: "k2", ref: id }))).toEqual([]);
  });
  it("a Telegram ok after a séance ack for the same alert adds nothing", () => {
    const h = live([tg(1)]);
    h.connect(sock("g1", "guardian", tg(1).gid));
    h.alert(3);
    const id = lastAlertId(h, tg(1).gid);
    h.send("g1", { type: "ack", id: "k1", ref: id });
    expect(notified(h.step({ kind: "telegram_result", gid: tg(1).gid, alertId: id, ok: true }))).toEqual([]);
  });
  it("never fires on pairing, on connect, on a failed send, or on a stale or unknown ack", () => {
    const h = live([tg(1), se(2)]);
    expect(notified(h.step({ kind: "add_guardian", guardian: tg(3) }))).toEqual([]);
    expect(notified(h.connect(sock("g2", "guardian", se(2).gid)))).toEqual([]);
    h.alert(3);
    const id = lastAlertId(h, se(2).gid);
    expect(notified(h.step({ kind: "telegram_result", gid: tg(1).gid, alertId: lastAlertId(h, tg(1).gid), ok: false }))).toEqual([]);
    expect(notified(h.send("g2", { type: "ack", id: "k1", ref: "not-an-alert" }))).toEqual([]);
    h.at(61_000);
    h.alert(5);
    expect(notified(h.send("g2", { type: "ack", id: "k2", ref: id }))).toEqual([]); // the older alert
    expect(h.state?.notified).toBe(false);
  });
  it("a telegram_result for another guardian's alert id does nothing", () => {
    const h = live([tg(1), tg(3)]);
    h.alert(3);
    const wrong = lastAlertId(h, tg(3).gid);
    expect(notified(h.step({ kind: "telegram_result", gid: tg(1).gid, alertId: wrong, ok: true }))).toEqual([]);
  });
  it("a station ack is not a guardian ack", () => {
    const h = live([tg(1)]);
    h.alert(3);
    expect(notified(h.send("st1", { type: "ack", id: "k", ref: lastAlertId(h, tg(1).gid) }))).toEqual([]);
  });
});
describe("Hang up now (R13.1, R13.2, R12.3, R12.4)", () => {
  it("a séance hangup_request reaches the station once per guardian per 10 s", () => {
    const h = live();
    h.connect(sock("g2", "guardian", se(2).gid));
    expect(sends(h.send("g2", { type: "hangup_request", id: "h1" }), "station")).toEqual([{ type: "hangup_request", id: "h1" }]);
    h.at(9_999);
    expect(sends(h.send("g2", { type: "hangup_request", id: "h2" }), "station")).toEqual([]);
    h.at(10_000);
    expect(sends(h.send("g2", { type: "hangup_request", id: "h3" }), "station")).toEqual([{ type: "hangup_request", id: "h3" }]);
  });
  it("two guardians each get their own request through", () => {
    const h = live([se(2), se(4)]);
    h.connect(sock("g2", "guardian", se(2).gid));
    h.connect(sock("g4", "guardian", se(4).gid));
    expect(sends(h.send("g2", { type: "hangup_request", id: "h1" }), "station")).toHaveLength(1);
    expect(sends(h.send("g4", { type: "hangup_request", id: "h2" }), "station")).toHaveLength(1);
  });
  it("the station's ack goes back to that guardian's sockets with the same reference", () => {
    const h = live();
    h.connect(sock("g2", "guardian", se(2).gid));
    h.send("g2", { type: "hangup_request", id: "h1" });
    expect(sends(h.send("st1", { type: "ack", id: "k1", ref: "h1" }), { gid: se(2).gid })).toEqual([{ type: "ack", ref: "h1" }]);
    expect(sends(h.send("st1", { type: "ack", id: "k2", ref: "unknown" }), { gid: se(2).gid })).toEqual([]);
  });
  it("the Telegram button reaches the station when the guardian row matches the chat", () => {
    const h = live();
    const effects = h.step({ kind: "telegram_hangup", sessionId: SID, gid: tg(1).gid, chatId: 1001 });
    expect(sends(effects, "station")).toHaveLength(1);
    expect(h.reply).toEqual({ kind: "hangup", result: "sent" });
    expect(h.step({ kind: "telegram_hangup", sessionId: SID, gid: tg(1).gid, chatId: 1001 })).toEqual([]);
    expect(h.reply).toEqual({ kind: "hangup", result: "sent" });
  });
  it("sends nothing when the chat differs, the guardian is unknown or is a séance guardian", () => {
    const h = live();
    for (const [gid, chatId] of [[tg(1).gid, 9999], ["nobody000000", 1001], [se(2).gid, 1002]] as const) {
      expect(h.step({ kind: "telegram_hangup", sessionId: SID, gid, chatId })).toEqual([]);
      expect(h.reply).toEqual({ kind: "hangup", result: "ignored" });
    }
  });
  it("answers offline when no station socket is open, and expired with no session or another session", () => {
    const h = live();
    h.disconnect("st1");
    expect(h.step({ kind: "telegram_hangup", sessionId: SID, gid: tg(1).gid, chatId: 1001 })).toEqual([]);
    expect(h.reply).toEqual({ kind: "hangup", result: "offline" });
    h.step({ kind: "telegram_hangup", sessionId: "other-session-00", gid: tg(1).gid, chatId: 1001 });
    expect(h.reply).toEqual({ kind: "hangup", result: "expired" });
    const empty = new Harness();
    empty.step({ kind: "telegram_hangup", sessionId: SID, gid: tg(1).gid, chatId: 1001 });
    expect(empty.reply).toEqual({ kind: "hangup", result: "expired" });
  });
});
describe("live_for (R5.3, R15.2)", () => {
  it("answers the session for a guardian in the room, and null for anyone else", () => {
    const h = live();
    h.step({ kind: "live_for", gid: se(2).gid });
    expect(h.reply).toEqual({ kind: "live_for", value: { sessionId: SID, expiresAt: T0 + 3_600_000 } });
    h.step({ kind: "live_for", gid: "stranger0000" });
    expect(h.reply).toEqual({ kind: "live_for", value: null });
    h.step({ kind: "remove_guardian", gid: se(2).gid });
    h.step({ kind: "live_for", gid: se(2).gid });
    expect(h.reply).toEqual({ kind: "live_for", value: null });
  });
  it("answers null for an empty room, with no effect", () => {
    const empty = new Harness();
    expect(empty.step({ kind: "live_for", gid: se(2).gid })).toEqual([]);
    expect(empty.reply).toEqual({ kind: "live_for", value: null });
  });
});
