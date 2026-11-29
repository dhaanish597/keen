// bugfix-station-room-sync M2, through the real controller and runtime: the room's 60-minute alarm ends the
// session while the station is still listening.
import { describe, expect, it } from "vitest";
import { SCAM_LINES, createWire } from "./test/wire.ts";
const flush = async (): Promise<void> => {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
};
describe("the room ended the session", () => {
  it("shows the offline state, then opens a new session quietly when the reason is expired", async () => {
    const w = createWire();
    await w.controller.start();
    w.say(SCAM_LINES[1]);
    const before = w.runtime.getView().station;
    expect(w.runtime.getView().sessionOpen).toBe(true);
    w.room.emit({ type: "ended", reason: "expired" });
    expect(w.runtime.getView().sessionOpen).toBe(false);
    expect(w.controller.getState()).toMatchObject({ phase: "listening", localOnly: true });
    await flush();
    expect(w.room.opens()).toBe(2);
    expect(w.runtime.getView().sessionOpen).toBe(true);
    expect(w.controller.getState()).toMatchObject({ phase: "listening", localOnly: false });
    const after = w.runtime.getView().station;
    expect(after.displayedStage).toBe(before.displayedStage);
    expect(after.cutIn.status).toBe(before.cutIn.status);
    expect(w.fx.spoken.filter((job) => job.kind === "cut_in")).toHaveLength(1);
  });
  it("does not open another session for a replaced or station-ended session", async () => {
    const w = createWire();
    await w.controller.start();
    w.room.emit({ type: "ended", reason: "replaced" });
    await flush();
    expect(w.room.opens()).toBe(1);
    expect(w.runtime.getView().sessionOpen).toBe(false);
    expect(w.controller.getState().localOnly).toBe(false);
  });
  it("does not reopen after the user stopped listening", async () => {
    const w = createWire();
    await w.controller.start();
    await w.controller.stop();
    w.room.emit({ type: "ended", reason: "expired" });
    await flush();
    expect(w.room.opens()).toBe(1);
  });
  it("keeps the keen card and the hang-up prompt open through the end of the session", async () => {
    const w = createWire();
    await w.controller.start();
    SCAM_LINES.forEach((line) => w.say(line));
    w.room.emit({ type: "hangup_request", id: "r1" });
    w.room.emit({ type: "ended", reason: "expired" });
    await flush();
    expect(w.cardOpen()).toBe(true);
    expect(w.runtime.getView().station.keenHangup).toBe(true);
  });
});
