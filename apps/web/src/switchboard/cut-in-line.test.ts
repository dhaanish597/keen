import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeWebSocket } from "./fake-websocket.ts";
import { createSwitchboardClient, type SwitchboardClient } from "./client.ts";
import { NOTIFY_WAIT_MS, chooseCutInLine, resolveCutInLine, waitForNotified } from "./cut-in-line.ts";
let client: SwitchboardClient;
beforeEach(() => {
  vi.useFakeTimers();
  FakeWebSocket.reset();
  client = createSwitchboardClient({ url: "wss://x/ws/sessions/abcdefghijklmnop?role=station", token: "t", WebSocketCtor: FakeWebSocket as unknown as typeof WebSocket, newId: () => "i" });
  client.connect();
  FakeWebSocket.instances[0]?.open();
});
afterEach(() => vi.useRealTimers());
const ws = (): FakeWebSocket => FakeWebSocket.instances[0] as FakeWebSocket;
const reachable = { type: "snapshot", verdict: null, notified: false, utterances: [], guardians: [{ gid: "tg0000000001", channel: "telegram", reachable: true }] };
describe("chooseCutInLine (R14.3, P31)", () => {
  it("is cutin.alerted only when the session is notified", () => {
    expect(chooseCutInLine(true)).toBe("cutin.alerted");
    expect(chooseCutInLine(false)).toBe("cutin.listening");
  });
});
describe("waitForNotified and resolveCutInLine", () => {
  it("is true at once when already notified, with no wait", async () => {
    ws().receive({ type: "guardian_notified", alertId: "a", via: "telegram", at: 1 });
    expect(await waitForNotified(client, NOTIFY_WAIT_MS, true)).toBe(true);
    expect(await resolveCutInLine(client)).toBe("cutin.alerted");
  });
  it("waits up to 3 s for a notification, and says alerted when it arrives in time", async () => {
    ws().receive(reachable);
    const line = resolveCutInLine(client);
    await vi.advanceTimersByTimeAsync(2999);
    ws().receive({ type: "guardian_notified", alertId: "a", via: "seance", at: 1 });
    expect(await line).toBe("cutin.alerted");
  });
  it("says listening when nothing arrives within 3 s", async () => {
    ws().receive(reachable);
    const line = resolveCutInLine(client);
    await vi.advanceTimersByTimeAsync(NOTIFY_WAIT_MS);
    expect(await line).toBe("cutin.listening");
    expect(NOTIFY_WAIT_MS).toBe(3000);
  });
  it("does not wait at all when nobody is reachable", async () => {
    let settled = false;
    const line = resolveCutInLine(client).then((v) => { settled = true; return v; });
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(true);
    expect(await line).toBe("cutin.listening");
    expect(await waitForNotified(client, NOTIFY_WAIT_MS, false)).toBe(false);
  });
  it("a late notification after the wait does not change the line already chosen", async () => {
    ws().receive(reachable);
    const line = resolveCutInLine(client);
    await vi.advanceTimersByTimeAsync(NOTIFY_WAIT_MS);
    ws().receive({ type: "guardian_notified", alertId: "a", via: "telegram", at: 1 });
    expect(await line).toBe("cutin.listening");
  });
});
