import { describe, expect, it } from "vitest";
import type { Stage } from "@keen/engine";
import { formatLength, foldReport, snapshotOf, type Snapshot } from "./call-report.ts";
const snap = (over: Partial<Snapshot> = {}): Snapshot => ({ live: true, stage: 0, cutInSpoken: false, notified: false, joined: false, now: 1_000, ...over });
describe("foldReport (calm-accessibility R1.3, the toll ticket)", () => {
  it("is null before a call and while idle", () => {
    expect(foldReport(null, snap({ live: false }))).toBeNull();
  });
  it("starts when listening starts and keeps the highest stage and every true fact", () => {
    let r = foldReport(null, snap({ now: 1_000 }));
    r = foldReport(r, snap({ stage: 3, cutInSpoken: true, now: 5_000 }));
    r = foldReport(r, snap({ stage: 2, notified: true, now: 9_000 }));
    r = foldReport(r, snap({ stage: 2, joined: true, now: 10_000 }));
    expect(r).toEqual({ maxStage: 3, startedAt: 1_000, endedAt: null, alerted: true, joined: true, keenSpoke: true });
  });
  it("closes when listening stops, and a closed report does not change", () => {
    let r = foldReport(null, snap({ stage: 4, now: 2_000 }));
    r = foldReport(r, snap({ live: false, now: 62_000 }));
    expect(r?.endedAt).toBe(62_000);
    expect(foldReport(r, snap({ live: false, now: 90_000 }))).toEqual(r);
    expect(foldReport(r, snap({ live: false, stage: 5, notified: true, now: 91_000 }))).toEqual(r);
  });
  it("starts a fresh report when a new call begins after a closed one", () => {
    let r = foldReport(null, snap({ stage: 4, notified: true, now: 1_000 }));
    r = foldReport(r, snap({ live: false, now: 2_000 }));
    r = foldReport(r, snap({ stage: 1, now: 3_000 }));
    expect(r).toEqual({ maxStage: 1, startedAt: 3_000, endedAt: null, alerted: false, joined: false, keenSpoke: false });
  });
});
describe("formatLength", () => {
  it.each([[0, "0:00"], [5_000, "0:05"], [65_000, "1:05"], [3_599_000, "59:59"], [3_725_000, "1:02:05"], [-5, "0:00"], [Number.NaN, "0:00"]])("%s ms is %s", (ms, text) => {
    expect(formatLength(ms)).toBe(text);
  });
});
describe("snapshotOf", () => {
  it("reads only stage numbers and flags from the station", () => {
    const station = { displayedStage: 3 as Stage, cutIn: { status: "shown" as const, waitUntil: null, line: "cutin.alerted" as const }, notified: true, joined: false };
    expect(snapshotOf("listening", station, 7)).toEqual({ live: true, stage: 3, cutInSpoken: true, notified: true, joined: false, now: 7 });
  });
  it("does not count a cut-in that was only shown as text as Keen speaking", () => {
    const station = { displayedStage: 3 as Stage, cutIn: { status: "text" as const, waitUntil: null, line: "cutin.listening" as const }, notified: false, joined: false };
    expect(snapshotOf("listening", station, 7).cutInSpoken).toBe(false);
  });
});
