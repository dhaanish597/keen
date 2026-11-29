// bugfix-station-room-sync M2: the room ended the session while the station is still listening.
import { describe, expect, it } from "vitest";
import { setup, settle } from "./test/controller-fixture.ts";
describe("reopen after the room ended the session", () => {
  it("opens one new session quietly while listening, without ending the old one or touching the recogniser", async () => {
    const { station, session, recognizer, onReset } = setup();
    await station.start();
    await station.reopenSession();
    expect(session.open).toHaveBeenCalledTimes(2);
    expect(session.end).not.toHaveBeenCalled();
    expect(recognizer.start).toHaveBeenCalledTimes(1);
    expect(recognizer.stop).not.toHaveBeenCalled();
    expect(onReset).not.toHaveBeenCalled();
    expect(station.getState()).toMatchObject({ phase: "listening", localOnly: false });
  });
  it("shows the local-only badge state while it opens and when it fails, and tries once", async () => {
    let calls = 0;
    const { station, session } = setup();
    session.open.mockImplementation(async () => (calls += 1) === 1);
    await station.start();
    const pending = station.reopenSession();
    expect(station.getState().localOnly).toBe(true);
    await pending;
    expect(station.getState().localOnly).toBe(true);
    expect(session.open).toHaveBeenCalledTimes(2);
  });
  it("does nothing when the station is not listening", async () => {
    const { station, session } = setup();
    await station.reopenSession();
    expect(session.open).not.toHaveBeenCalled();
  });
  it("does not open a second session when asked twice at once", async () => {
    const { station, session } = setup();
    await station.start();
    await Promise.all([station.reopenSession(), station.reopenSession()]);
    expect(session.open).toHaveBeenCalledTimes(2);
  });
  it("a Stop during the reopen ends the new session and leaves nothing open", async () => {
    const { station, session, onReset } = setup();
    await station.start();
    const pending = station.reopenSession();
    await station.stop();
    await pending;
    await settle();
    expect(onReset).toHaveBeenCalledTimes(1);
    // Once by the Stop, and once for the session that finished opening after it: nothing stays connected.
    expect(session.end).toHaveBeenCalledTimes(2);
    expect(station.getState().phase).toBe("idle");
  });
});
