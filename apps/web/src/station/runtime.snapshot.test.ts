// bugfix-stale-station-snapshot (H2): what a reload leaves behind must not silence the next call.
import { describe, expect, it } from "vitest";
import { SESSION_SNAPSHOT_KEY } from "./core/persist.ts";
import { createStationRuntime } from "./runtime.ts";
import { SCAM_LINES } from "./test/wire.ts";
import { fakeEffects, fakeRoom, memoryStorage } from "./test/fakes.ts";
const OLD = JSON.stringify({ sessionId: "oldoldoldoldoldo", displayedStage: 5, cutIn: "spoken", keen: { fired: true, closed: true } });
function build(snapshot: string | null, opened: boolean, storageKey?: string) {
  const store = memoryStorage();
  if (snapshot !== null) store.setItem(storageKey ?? SESSION_SNAPSHOT_KEY, snapshot);
  const fx = fakeEffects();
  let clock = 1_000;
  let n = 0;
  const room = fakeRoom(opened ? { sessionId: "newnewnewnewnewn", token: "tok", telegramGuardians: 0 } : null);
  const rt = createStationRuntime({
    now: () => clock, lang: () => "en", room, fetchFn: (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch,
    sessionStorage: store, effects: fx, newId: () => `id${(n += 1)}`.padEnd(8, "x"),
  });
  const say = (text: string): void => (clock += 500, rt.onFinal({ text, at: clock }));
  return { rt, fx, store, say };
}
const kinds = (fx: ReturnType<typeof fakeEffects>) => fx.spoken.map((job) => job.kind);
function playCall(t: ReturnType<typeof build>): void {
  SCAM_LINES.forEach((line) => t.say(line));
  for (let i = 0; i < 4; i += 1) t.fx.finish();
}
describe("a snapshot from an earlier call", () => {
  it("does not silence the cut-in and the keen of a call in a new session", async () => {
    const t = build(OLD, true);
    expect(t.rt.getView().station.displayedStage).toBe(0); // idle: no live session, so no restored meter
    await t.rt.port.open("en");
    expect(t.rt.getView().station.displayedStage).toBe(0);
    playCall(t);
    await Promise.resolve();
    expect(kinds(t.fx)).toContain("cut_in");
    expect(kinds(t.fx)).toContain("keen");
    expect(t.rt.getView().station.keen).toEqual({ fired: true, closed: false });
  });
  it("does the same for a call that stays on this device because no session opened", async () => {
    const t = build(OLD, false);
    expect(await t.rt.port.open("en")).toBe(false);
    playCall(t);
    await Promise.resolve();
    expect(kinds(t.fx)).toContain("cut_in");
    expect(kinds(t.fx)).toContain("keen");
  });
  it("replaces the old snapshot with one of the new session", async () => {
    const t = build(OLD, true);
    await t.rt.port.open("en");
    t.say(SCAM_LINES[1]);
    expect(JSON.parse(t.store.getItem(SESSION_SNAPSHOT_KEY) ?? "{}")).toMatchObject({ sessionId: "newnewnewnewnewn", keen: { fired: false } });
  });
});
describe("an open keen card from an earlier call", () => {
  const OPEN = JSON.stringify({ sessionId: "oldoldoldoldoldo", displayedStage: 5, cutIn: "spoken", keen: { fired: true, closed: false } });
  it("shows after a reload, stays until it is held closed, and then the call has its own keen", async () => {
    const t = build(OPEN, true);
    expect(t.rt.getView().station.keen).toEqual({ fired: true, closed: false });
    await t.rt.port.open("en");
    expect(t.rt.getView().station.keen).toEqual({ fired: true, closed: false });
    t.rt.dispatch({ kind: "keen_closed" });
    expect(t.rt.getView().station.keen).toEqual({ fired: false, closed: false });
    playCall(t);
    await Promise.resolve();
    expect(kinds(t.fx).filter((k) => k === "keen")).toHaveLength(1);
  });
});
