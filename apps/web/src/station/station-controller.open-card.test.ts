import { describe, expect, it } from "vitest";
import { error, final, setup, settle } from "./test/controller-fixture.ts";
describe("a card or prompt is open (bugfix-keen-card-self-close H1)", () => {
  const FATAL = ["audio-capture", "not-allowed", "service-not-allowed", "language-not-supported"];
  it.each(FATAL)("%s stops the recogniser and the wake lock, and does not reset or end the session", async (code) => {
    const { station, emit, calls, onReset, session, recognizer, setKeepOpen } = setup();
    await station.start();
    setKeepOpen(true);
    calls.length = 0;
    emit(error(code));
    await settle();
    expect(recognizer.stop).toHaveBeenCalledTimes(1);
    expect(calls).toContain("wake.release");
    expect(onReset).not.toHaveBeenCalled();
    expect(session.end).not.toHaveBeenCalled();
    expect(station.getState()).toMatchObject({ phase: "idle", stoppedOpen: true });
  });
  it("still shows why listening stopped", async () => {
    const { station, emit, setKeepOpen } = setup();
    await station.start();
    setKeepOpen(true);
    emit(error("not-allowed"));
    expect(station.getState()).toMatchObject({ micDenied: true, stoppedOpen: true });
  });
  it("resets once, when settle finds nothing open, and not before", async () => {
    const { station, emit, onReset, session, setKeepOpen } = setup();
    await station.start();
    setKeepOpen(true);
    emit(error("audio-capture"));
    await station.settle();
    expect(onReset).not.toHaveBeenCalled();
    setKeepOpen(false);
    await station.settle();
    await station.settle();
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(session.end).toHaveBeenCalledTimes(1);
    expect(station.getState().stoppedOpen).toBe(false);
  });
  it("settle does nothing while listening", async () => {
    const { station, onReset } = setup();
    await station.start();
    await station.settle();
    expect(onReset).not.toHaveBeenCalled();
    expect(station.getState().phase).toBe("listening");
  });
  it("the user's Stop resets even though the card is open", async () => {
    const { station, emit, onReset, setKeepOpen } = setup();
    await station.start();
    setKeepOpen(true);
    emit(error("audio-capture"));
    await station.stop();
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(station.getState().stoppedOpen).toBe(false);
  });
  it("Start while it is held open listens again on the same session", async () => {
    const { station, emit, session, recognizer, onReset, setKeepOpen } = setup();
    await station.start();
    setKeepOpen(true);
    emit(error("audio-capture"));
    await station.start();
    expect(recognizer.start).toHaveBeenCalledTimes(2);
    expect(session.open).toHaveBeenCalledTimes(1);
    expect(onReset).not.toHaveBeenCalled();
    expect(station.getState()).toMatchObject({ phase: "listening", stoppedOpen: false, fatalError: null });
  });
  it("ignores late recogniser events after the stop, and keeps no finals", async () => {
    const { station, emit, onFinal, setKeepOpen } = setup();
    await station.start();
    emit(final("some private words here"));
    setKeepOpen(true);
    emit(error("audio-capture"));
    emit(final("late words from the recogniser"));
    expect(onFinal).toHaveBeenCalledTimes(1);
    expect(station.recentFinals()).toEqual([]);
  });
  it("a network error never stops anything", async () => {
    const { station, emit, onReset, setKeepOpen } = setup();
    await station.start();
    setKeepOpen(true);
    emit(error("network"));
    expect(onReset).not.toHaveBeenCalled();
    expect(station.getState()).toMatchObject({ phase: "listening", offlineSpeech: true });
  });
  it("with nothing open a fatal error resets, as before", async () => {
    const { station, emit, onReset } = setup();
    await station.start();
    emit(error("audio-capture"));
    await settle();
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
