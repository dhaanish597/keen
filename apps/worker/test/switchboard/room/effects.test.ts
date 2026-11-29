import { describe, expect, it } from "vitest";
import { type EffectPorts, runEffects } from "../../../src/room/effects.ts";
import { loadState, saveState, type KeyValue } from "../../../src/room/storage.ts";
import type { Effect, RoomState } from "../../../src/room/state.ts";
import { Harness, META, se, sock, tg } from "./helpers.ts";
function ports(log: string[], over: Partial<EffectPorts> = {}): EffectPorts {
  return {
    send: (to, m) => { log.push(`send:${JSON.stringify(to)}:${m.type}`); },
    close: (to, code) => { log.push(`close:${JSON.stringify(to)}:${code}`); },
    stats: (id) => { log.push(`stats:${id}`); },
    markWipe: async () => { log.push("markWipe"); },
    deleteAlarm: async () => { log.push("deleteAlarm"); },
    setAlarm: async (at) => { log.push(`setAlarm:${at}`); },
    deleteAll: async () => { log.push("deleteAll"); },
    save: async () => { log.push("save"); },
    telegram: async (e) => { log.push(`telegram:${e.gid}`); return true; },
    now: () => 1000,
    log: (message) => { log.push(`log:${message}`); },
    ...over,
  };
}
const taar = (gid: string): Effect => ({ kind: "telegram_taar", gid, chatId: 1, alertId: `a-${gid}`, stage: 3, lang: "en" });
describe("runEffects (R10.6, R15.1)", () => {
  it("performs socket effects before any Telegram request, and Telegram last", async () => {
    const log: string[] = [];
    await runEffects([taar("g1"), { kind: "send", to: "station", message: { type: "hangup_request", id: "h" } }, { kind: "set_alarm", at: 5 }], ports(log));
    expect(log.indexOf("send:\"station\":hangup_request")).toBeLessThan(log.indexOf("telegram:g1"));
    expect(log.indexOf("save")).toBeLessThan(log.indexOf("telegram:g1"));
    expect(log.indexOf("setAlarm:5")).toBeLessThan(log.indexOf("telegram:g1"));
  });
  it("deletes the alarm before deleteAll, closes sockets first and saves a new session after the wipe", async () => {
    const log: string[] = [];
    await runEffects([
      { kind: "send", to: "all", message: { type: "session_ended", reason: "replaced" } },
      { kind: "close", to: "all", code: 1000 }, { kind: "delete_all" }, { kind: "set_alarm", at: 77 },
    ], ports(log));
    expect(log).toEqual(['send:"all":session_ended', 'close:"all":1000', "markWipe", "deleteAlarm", "deleteAll", "save", "setAlarm:77"]);
  });
  it("re-arms the alarm 60 s later and logs when deleteAll throws", async () => {
    const log: string[] = [];
    await runEffects([{ kind: "delete_all" }], ports(log, { deleteAll: async () => { throw new Error("boom"); } }));
    expect(log).toContain("log:room_delete_failed");
    expect(log).toContain("setAlarm:61000");
  });
  it("returns each Telegram outcome with its alert id, runs them in parallel and counts a throw as not ok", async () => {
    const outcomes = await runEffects([taar("g1"), taar("g2")], ports([], { telegram: async (e) => { if (e.gid === "g2") throw new Error("x"); return true; } }));
    expect(outcomes).toEqual([{ gid: "g1", alertId: "a-g1", ok: true }, { gid: "g2", alertId: "a-g2", ok: false }]);
  });
  it("deleteAlarm when the reducer asks for no alarm", async () => {
    const log: string[] = [];
    await runEffects([{ kind: "set_alarm", at: null }], ports(log));
    expect(log).toEqual(["save", "deleteAlarm"]);
  });
});
class MemoryKv implements KeyValue {
  data = new Map<string, unknown>();
  puts: string[] = [];
  async get<T>(key: string): Promise<T | undefined> { return this.data.get(key) as T | undefined; }
  async put(key: string, value: unknown): Promise<void> { this.puts.push(key); this.data.set(key, structuredClone(value)); }
  async delete(key: string): Promise<unknown> { return this.data.delete(key); }
}
describe("room storage", () => {
  it("round-trips a session through the room and transcript keys", async () => {
    const h = new Harness();
    h.init([tg(1), se(2)]);
    h.connect(sock("st1", "station"));
    h.send("st1", { type: "utterance", id: "u1", t: 1, text: "hello" });
    h.alert(3);
    const kv = new MemoryKv();
    await saveState(kv, null, h.state);
    expect([...kv.data.keys()].sort()).toEqual(["room", "transcript"]);
    expect(await loadState(kv)).toEqual(h.state);
  });
  it("writes only what changed", async () => {
    const h = new Harness();
    h.init([tg(1)]);
    const kv = new MemoryKv();
    await saveState(kv, null, h.state);
    kv.puts.length = 0;
    const before: RoomState = h.state;
    await saveState(kv, before, before);
    expect(kv.puts).toEqual([]);
    h.connect(sock("st1", "station"));
    h.send("st1", { type: "utterance", id: "u1", t: 1, text: "hello" });
    await saveState(kv, before, h.state);
    expect(kv.puts).toEqual(["transcript"]);
  });
  it("answers null for an empty store and for a stored value that fails the schema", async () => {
    const kv = new MemoryKv();
    expect(await loadState(kv)).toBeNull();
    await kv.put("room", { meta: { sessionId: 1 } });
    expect(await loadState(kv)).toBeNull();
    void META;
  });
});
