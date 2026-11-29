// bugfix-station-room-sync: what the station sends again after a reconnect (M1), and what it does when
// the room ends the session under it (M2).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStationRuntime, type StationRuntime } from "./runtime.ts";
import { fakeEffects, fakeRoom, memoryStorage, type FakeRoom } from "./test/fakes.ts";
const STAGE3 = "you must not tell anyone and do not tell your family about this call, stay on the line";
type Harness = { rt: StationRuntime; room: FakeRoom; at: (ms: number) => void; say: (text: string) => void; reopen: () => void; ended: string[] };
function setup(): Harness {
  const room = fakeRoom({ sessionId: "abcdefghijklmnop", token: "tok-1", telegramGuardians: 0 });
  let clock = 1_000;
  let n = 0;
  const ended: string[] = [];
  const rt = createStationRuntime({
    now: () => clock, lang: () => "en", room, fetchFn: (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch,
    sessionStorage: memoryStorage(), effects: fakeEffects(), newId: () => `id${(n += 1)}`.padEnd(8, "x"),
    onSessionEnded: (reason) => void ended.push(reason),
  });
  return {
    rt, room, ended, at: (ms) => void (clock = ms),
    say: (text) => (clock += 100, rt.onFinal({ text, at: clock })),
    reopen: () => room.emit({ type: "status", status: "open" }),
  };
}
const sentTypes = (room: FakeRoom): string[] => room.sent.map((m) => m.type);
const alerts = (room: FakeRoom) => room.sent.filter((m) => m.type === "alert");
const notified = { type: "message", message: { type: "guardian_notified", alertId: "room-alert-1", via: "telegram", at: 1 } } as const;
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
describe("M1 alerts after a reconnect", () => {
  it("does not send a delivered alert again within the 60 s window", async () => {
    const h = setup();
    await h.rt.port.open("en");
    h.say(STAGE3);
    expect(alerts(h.room)).toHaveLength(1);
    h.room.sent.length = 0;
    h.at(30_000);
    h.reopen();
    expect(sentTypes(h.room)).toEqual(["verdict"]);
  });
  it("sends an alert nobody was notified of at most once per 60 s window, however often the socket reconnects", async () => {
    const h = setup();
    await h.rt.port.open("en");
    h.say(STAGE3);
    h.room.sent.length = 0;
    const resentAt = (ms: number): number => {
      h.at(ms);
      h.room.sent.length = 0;
      h.reopen();
      return alerts(h.room).length;
    };
    expect(resentAt(70_000)).toBe(1);
    expect(resentAt(80_000)).toBe(0);
    expect(resentAt(129_999)).toBe(0);
    expect(resentAt(130_000)).toBe(1);
  });
  it("stops resending once a guardian was notified (guardian_notified)", async () => {
    const h = setup();
    await h.rt.port.open("en");
    h.say(STAGE3);
    h.room.emit(notified);
    h.room.sent.length = 0;
    h.at(300_000);
    h.reopen();
    expect(sentTypes(h.room)).toEqual(["verdict"]);
  });
  it("stops resending when the room's snapshot says a guardian was notified while the socket was down", async () => {
    const h = setup();
    await h.rt.port.open("en");
    h.say(STAGE3);
    h.at(300_000);
    h.reopen();
    h.room.emit({ type: "message", message: { type: "snapshot", verdict: null, notified: true, utterances: [], guardians: [] } });
    h.room.sent.length = 0;
    h.at(400_000);
    h.reopen();
    expect(alerts(h.room)).toHaveLength(0);
  });
  it("still sends an alert that never left the device, once, as soon as the socket opens", async () => {
    const h = setup();
    h.say(STAGE3);
    expect(alerts(h.room)).toHaveLength(0);
    await h.rt.port.open("en");
    h.room.sent.length = 0;
    h.at(2_000);
    h.reopen();
    expect(alerts(h.room)).toHaveLength(1);
    h.room.sent.length = 0;
    h.at(3_000);
    h.reopen();
    expect(alerts(h.room)).toHaveLength(0);
  });
  it("sends an undelivered alert even after another guardian was notified of an earlier one", async () => {
    const h = setup();
    await h.rt.port.open("en");
    h.say(STAGE3);
    h.room.emit(notified);
    h.room.close();
    h.say("transfer the money to the safe account now, send the amount by UPI today");
    await h.rt.port.open("en");
    h.room.sent.length = 0;
    h.reopen();
    expect(alerts(h.room)).toHaveLength(1);
  });
  it("an ack from the room still removes the alert", async () => {
    const h = setup();
    await h.rt.port.open("en");
    h.say(STAGE3);
    const alert = alerts(h.room)[0] as { id: string };
    h.room.emit({ type: "message", message: { type: "ack", ref: alert.id } });
    h.room.sent.length = 0;
    h.at(300_000);
    h.reopen();
    expect(alerts(h.room)).toHaveLength(0);
  });
});
describe("M2 the room ends the session", () => {
  it("clears the session at once, so the family is no longer shown as reachable, and says why", async () => {
    const h = setup();
    await h.rt.port.open("en");
    expect(h.rt.getView().sessionOpen).toBe(true);
    h.room.emit({ type: "ended", reason: "expired" });
    expect(h.rt.getView().sessionOpen).toBe(false);
    expect(h.rt.getView().station).toMatchObject({ reachable: 0, notified: false, sessionId: null });
    expect(h.ended).toEqual(["expired"]);
  });
  it("makes no analyze call and sends nothing for the dead session", async () => {
    const h = setup();
    await h.rt.port.open("en");
    h.room.emit({ type: "ended", reason: "expired" });
    h.room.close();
    h.room.sent.length = 0;
    h.say(STAGE3);
    h.at(10_000);
    h.rt.tick();
    expect(h.room.sent).toEqual([]);
  });
  it("opens the next session with the same state, and the new session is what sessionOpen reports", async () => {
    const h = setup();
    await h.rt.port.open("en");
    h.say(STAGE3);
    h.room.emit({ type: "ended", reason: "expired" });
    expect(await h.rt.port.open("en")).toBe(true);
    expect(h.rt.getView().sessionOpen).toBe(true);
    expect(h.rt.getView().station.displayedStage).toBeGreaterThanOrEqual(3);
    expect(h.rt.getView().station.cutIn.status).not.toBe("idle");
  });
  it("tells the owner of the runtime for every reason, so it can decide", async () => {
    const h = setup();
    await h.rt.port.open("en");
    h.room.emit({ type: "ended", reason: "replaced" });
    expect(h.ended).toEqual(["replaced"]);
  });
});
