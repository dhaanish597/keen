// M3 (bugfix-room-wipe-and-split-numbers): a failed deleteAll() must not bring the ended session
// back. The `wipe_pending` marker makes the room an ended room until a delete succeeds.
import { describe, expect, it } from "vitest";
import { type EffectPorts, runEffects } from "../../../src/room/effects.ts";
import { type KeyValue, isWipePending, loadState, markWipePending, saveState } from "../../../src/room/storage.ts";
import { Harness, T0, closes, se, sends, sock } from "./helpers.ts";
const MIN = 60_000;
function ended(): Harness {
  const h = new Harness();
  h.init([se(1)]);
  h.connect(sock("st1", "station"));
  h.send("st1", { type: "utterance", id: "u1", t: 1, text: "hello there" });
  h.at(10 * MIN);
  h.deleteFails = 1;
  h.send("st1", { type: "end_session", id: "e1" });
  return h;
}
describe("a failed wipe (M3 · R15.1, R15.2)", () => {
  it("keeps the room ended and re-arms the alarm 60 s later", () => {
    const h = ended();
    expect(h.wipePending).toBe(true);
    expect(h.alarmAt).toBe(T0 + 11 * MIN);
  });
  it("rejects a guardian who reconnects before the retry, with no snapshot", () => {
    const h = ended();
    const effects = h.connect(sock("g1", "guardian", se(1).gid));
    expect(closes(effects)).toEqual([{ to: { socket: "g1" }, code: 4010 }]);
    expect(sends(effects, { socket: "g1" })).toEqual([]);
  });
  it("answers isLive false and liveFor null while the marker exists", () => {
    const h = ended();
    h.step({ kind: "is_live", sessionId: h.meta.sessionId });
    expect(h.reply).toEqual({ kind: "is_live", value: false });
    h.step({ kind: "live_for", gid: se(1).gid });
    expect(h.reply).toEqual({ kind: "live_for", value: null });
  });
  it("the retry alarm wipes even though expiresAt is 49 minutes away", () => {
    const h = ended();
    h.at(11 * MIN);
    const effects = h.alarm();
    expect(effects).toContainEqual({ kind: "delete_all" });
    expect(h.wipePending).toBe(false);
    expect(h.alarmAt).toBeNull();
  });
  it("another failure sets another alarm, and the marker stays", () => {
    const h = ended();
    h.deleteFails = 1;
    h.at(11 * MIN);
    h.alarm();
    expect(h.wipePending).toBe(true);
    expect(h.alarmAt).toBe(T0 + 12 * MIN);
    h.at(12 * MIN);
    h.alarm();
    expect(h.wipePending).toBe(false);
  });
  it("a new init while the marker exists wipes first and starts the new session", () => {
    const h = ended();
    h.at(10 * MIN + 5000);
    const effects = h.init([se(1)], { sessionId: "sess-bbbbbbbbbbbb", expiresAt: T0 + 70 * MIN });
    expect(effects.some((e) => e.kind === "delete_all")).toBe(true);
    expect(h.wipePending).toBe(false);
    expect(h.state?.meta.sessionId).toBe("sess-bbbbbbbbbbbb");
    expect(h.state?.transcript).toEqual([]);
  });
  it("if that wipe fails too, the new session is live and the old marker does not wipe it", () => {
    const h = ended();
    h.deleteFails = 1;
    h.init([se(1)], { sessionId: "sess-bbbbbbbbbbbb", expiresAt: T0 + 70 * MIN });
    expect(h.wipePending).toBe(false);
    expect(h.state?.meta.sessionId).toBe("sess-bbbbbbbbbbbb");
  });
});
describe("the marker and the delete both fail (privacy audit L3)", () => {
  const doubleFailure = (): Harness => ended(true);
  function ended(failMarker: boolean): Harness {
    const h = new Harness();
    h.init([se(1)]);
    h.connect(sock("st1", "station"));
    h.send("st1", { type: "utterance", id: "u1", t: 1, text: "hello there" });
    h.at(10 * MIN);
    h.deleteFails = 1;
    h.markFails = failMarker;
    h.send("st1", { type: "end_session", id: "e1" });
    return h;
  }
  it("leaves the old session in storage with a retry alarm 60 s later", () => {
    const h = doubleFailure();
    expect(h.wipePending).toBe(false);
    expect(h.state).not.toBeNull();
    expect(h.alarmAt).toBe(T0 + 11 * MIN);
  });
  it("the retry alarm revives the room, and it still sets the alarm that will wipe it at expiry", () => {
    const h = doubleFailure();
    h.at(11 * MIN);
    const effects = h.alarm();
    expect(h.state).not.toBeNull();
    expect(effects).toContainEqual({ kind: "set_alarm", at: h.meta.expiresAt });
    expect(h.alarmAt).toBe(h.meta.expiresAt);
  });
  it("then the expiry alarm deletes everything", () => {
    const h = doubleFailure();
    h.at(11 * MIN);
    h.alarm();
    h.at(60 * MIN);
    const effects = h.alarm();
    expect(effects).toContainEqual({ kind: "delete_all" });
    expect(h.state).toBeNull();
  });
  it("any alarm that leaves a live session asks for the next alarm", () => {
    for (const minute of [1, 5, 30, 59]) {
      const h = new Harness();
      h.init([se(1)]);
      h.at(minute * MIN);
      expect(h.alarm()).toContainEqual({ kind: "set_alarm", at: h.meta.expiresAt });
    }
  });
});
function ports(log: string[], over: Partial<EffectPorts> = {}): EffectPorts {
  return {
    send: () => undefined, close: () => undefined, stats: () => undefined,
    markWipe: async () => { log.push("markWipe"); },
    deleteAlarm: async () => { log.push("deleteAlarm"); },
    setAlarm: async (at) => { log.push(`setAlarm:${at}`); },
    deleteAll: async () => { log.push("deleteAll"); },
    save: async (force) => { log.push(`save:${force}`); },
    telegram: async () => true, now: () => 1000, log: (event) => { log.push(`log:${event}`); },
    ...over,
  };
}
describe("wipe effects (M3)", () => {
  it("writes the marker before the alarm is deleted and before deleteAll", async () => {
    const log: string[] = [];
    await runEffects([{ kind: "delete_all" }], ports(log));
    expect(log).toEqual(["markWipe", "deleteAlarm", "deleteAll", "save:false"]);
  });
  it("on failure: logs, re-arms 60 s later and tells save to overwrite", async () => {
    const log: string[] = [];
    await runEffects([{ kind: "delete_all" }], ports(log, { deleteAll: async () => { throw new Error("boom"); } }));
    expect(log).toEqual(["markWipe", "deleteAlarm", "log:room_delete_failed", "setAlarm:61000", "save:true"]);
  });
  it("still tries the delete when the marker cannot be written", async () => {
    const log: string[] = [];
    await runEffects([{ kind: "delete_all" }], ports(log, { markWipe: async () => { throw new Error("no"); } }));
    expect(log).toContain("deleteAll");
    expect(log).toContain("log:room_mark_failed");
  });
});
class Kv implements KeyValue {
  data = new Map<string, unknown>();
  async get<T>(key: string): Promise<T | undefined> { return this.data.get(key) as T | undefined; }
  async put(key: string, value: unknown): Promise<void> { this.data.set(key, structuredClone(value)); }
  async delete(key: string): Promise<unknown> { return this.data.delete(key); }
}
describe("wipe marker in storage (M3)", () => {
  it("is absent, then set, and read back", async () => {
    const kv = new Kv();
    expect(await isWipePending(kv)).toBe(false);
    await markWipePending(kv);
    expect(await isWipePending(kv)).toBe(true);
  });
  it("a forced save of a live session overwrites both keys and clears the marker", async () => {
    const h = new Harness();
    h.init([se(1)]);
    const session = h.state;
    const kv = new Kv();
    await markWipePending(kv);
    kv.data.set("transcript", [{ id: "old", t: 1, text: "old text" }]);
    await saveState(kv, session, session, true);
    expect(await isWipePending(kv)).toBe(false);
    expect(kv.data.get("transcript")).toEqual([]);
    expect((await loadState(kv))?.meta.sessionId).toBe(session?.meta.sessionId);
  });
});
