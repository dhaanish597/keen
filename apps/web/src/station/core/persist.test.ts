import { describe, expect, it } from "vitest";
import { SESSION_SNAPSHOT_KEY, clearSnapshot, loadSnapshot, saveSnapshot, type PersistSnapshot } from "./persist.ts";
const snap: PersistSnapshot = { sessionId: "abc", displayedStage: 3, cutIn: "spoken", keen: { fired: false, closed: false } };
describe("persist", () => {
  it("round-trips a snapshot and clears it", () => {
    window.sessionStorage.clear();
    saveSnapshot(window.sessionStorage, snap);
    expect(loadSnapshot(window.sessionStorage)).toEqual(snap);
    clearSnapshot(window.sessionStorage);
    expect(loadSnapshot(window.sessionStorage)).toBeNull();
  });
  it("ignores and removes a value that is not a snapshot", () => {
    for (const bad of ["{", JSON.stringify({ ...snap, transcript: "hello" }), JSON.stringify({ ...snap, displayedStage: 9 })]) {
      window.sessionStorage.setItem(SESSION_SNAPSHOT_KEY, bad);
      expect(loadSnapshot(window.sessionStorage)).toBeNull();
      expect(window.sessionStorage.getItem(SESSION_SNAPSHOT_KEY)).toBeNull();
    }
  });
  it("round-trips a cut-in that was only shown as text", () => {
    window.sessionStorage.clear();
    saveSnapshot(window.sessionStorage, { ...snap, cutIn: "text" });
    expect(loadSnapshot(window.sessionStorage)?.cutIn).toBe("text");
  });
});
