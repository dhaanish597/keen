import { env, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GuardianSeed, RoomMeta } from "../../../src/room/state.ts";
afterEach(() => vi.restoreAllMocks());
const SID = "sess-aaaaaaaaaaa";
const SE: GuardianSeed = { gid: "seance000001", kind: "seance", chatId: null, lang: "en" };
const meta = (): RoomMeta => ({
  sessionId: SID, stationId: "station-aaaaaaaa", nickname: "Amma", mode: "live", lang: "en",
  origin: "https://keen.example", createdAt: Date.now(), expiresAt: Date.now() + 3_600_000,
});
let n = 0;
const room = () => env.SESSION_ROOM.getByName(`st:wipe-${n++}`);
const headers = (role: "station" | "guardian", gid?: string): Record<string, string> => ({
  upgrade: "websocket", "x-keen-role": role, "x-keen-session": SID, "sec-websocket-protocol": "keen.v1",
  ...(gid === undefined ? {} : { "x-keen-gid": gid }),
});
const keys = (stub: ReturnType<typeof room>) => runInDurableObject(stub, async (_i, state) => [...(await state.storage.list()).keys()].sort());
async function endWithFailingDelete(stub: ReturnType<typeof room>, failures: number): Promise<void> {
  await stub.init({ meta: meta(), guardians: [SE] });
  const res = await stub.fetch("https://room.test/ws", { headers: headers("station") });
  const ws = res.webSocket as WebSocket;
  ws.accept();
  ws.send(JSON.stringify({ type: "utterance", id: "u1", t: 1, text: "hello there" }));
  await new Promise((r) => setTimeout(r, 50));
  await runInDurableObject(stub, async (_i, state) => {
    const spy = vi.spyOn(state.storage, "deleteAll");
    for (let i = 0; i < failures; i += 1) spy.mockRejectedValueOnce(new Error("storage unavailable"));
  });
  ws.send(JSON.stringify({ type: "end_session", id: "e1" }));
  await new Promise((r) => setTimeout(r, 100));
}
describe("SessionRoom after a failed deleteAll (M3 · R15.1, R15.2)", () => {
  it("refuses a guardian reconnect, then the retry alarm wipes storage", async () => {
    const stub = room();
    await endWithFailingDelete(stub, 1);
    expect(await keys(stub)).toContain("transcript"); // the delete failed: data is still there
    const back = await stub.fetch("https://room.test/ws", { headers: headers("guardian", SE.gid) });
    expect(back.status).toBe(410);
    expect(await stub.isLive(SID)).toBe(false);
    expect(await runInDurableObject(stub, (_i, state) => state.storage.getAlarm())).not.toBeNull();
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await keys(stub)).toEqual([]);
    expect(await runInDurableObject(stub, (_i, state) => state.storage.getAlarm())).toBeNull();
  });
  it("sets another alarm when the retry fails too, and wipes on the next one", async () => {
    const stub = room();
    await endWithFailingDelete(stub, 2);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await keys(stub)).toContain("wipe_pending");
    expect(await runInDurableObject(stub, (_i, state) => state.storage.getAlarm())).not.toBeNull();
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await keys(stub)).toEqual([]);
  });
});
