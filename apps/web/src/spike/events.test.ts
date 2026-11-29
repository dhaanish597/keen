import { describe, expect, it } from "vitest";
import { INITIAL_VIEW, eventToEntry, reduceView } from "./events.ts";
import { IDLE_SPEECH } from "../station/speech/speech-activity.ts";

describe("eventToEntry", () => {
  it("logs a clean final with its confidence and no flags", () => {
    const entry = eventToEntry({ type: "final", text: "hello there", confidence: 0.8, at: 1 }, IDLE_SPEECH);
    expect(entry).toEqual({ kind: "final", text: "hello there", confidence: 0.8, flags: [] });
  });
  it("flags a final captured while the station spoke", () => {
    const speech = { speaking: true, lastEndAt: null, lastText: "this is keen" };
    const entry = eventToEntry({ type: "final", text: "hello", confidence: 0.5, at: 1 }, speech);
    expect(entry?.flags).toEqual(["possible self-echo: captured while speaking"]);
  });
  it("logs errors with code and message", () => {
    const entry = eventToEntry({ type: "error", code: "network", message: "", at: 1 }, IDLE_SPEECH);
    expect(entry).toMatchObject({ kind: "error", text: "network" });
  });
  it("does not log interim text", () => {
    expect(eventToEntry({ type: "interim", text: "hel" }, IDLE_SPEECH)).toBeNull();
  });
});

describe("reduceView", () => {
  it("tracks interim text, clearing it on a final", () => {
    const withInterim = reduceView(INITIAL_VIEW, { type: "interim", text: "hel" });
    expect(withInterim.interim).toBe("hel");
    expect(reduceView(withInterim, { type: "final", text: "hello", confidence: 1, at: 0 }).interim).toBe("");
  });
  it("counts duplicates and restarts", () => {
    const a = reduceView(INITIAL_VIEW, { type: "duplicate", text: "x", at: 0 });
    const b = reduceView(a, { type: "restart", count: 3, at: 0 });
    expect(b).toMatchObject({ duplicates: 1, restarts: 3 });
  });
});
