// Android Chrome often ends an utterance without ever sending it as final. The recogniser keeps the
// latest interim and commits it as a final (bugfix-android-device, bug 2). The interim texts below are
// verbatim from the Samsung F15 run.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeRecognition } from "../test/fake-recognition.ts";
import { createRecognizer, type RecognizerEvent } from "./recognizer.ts";

let rec: FakeRecognition;
let events: RecognizerEvent[];
let clock: number;

const setup = () => createRecognizer({ create: () => (rec = new FakeRecognition()), now: () => clock, onEvent: (event) => events.push(event) });
const finals = (): string[] => events.flatMap((e) => (e.type === "final" ? [e.text] : []));
const interim = (text: string, index = 0): void =>
  rec.say([...Array.from({ length: index }, () => ({ text: "earlier", final: true })), { text, final: false }], index);
const GROWING = ["that", "that is", "that is not", "that is not possible", "that is not possible with k"];

beforeEach(() => {
  vi.useFakeTimers();
  events = [];
  clock = 0;
});
afterEach(() => vi.useRealTimers());

describe("a pending interim becomes a final", () => {
  it("when the result list resets without a final: the next list starts with another word", () => {
    setup().start("en-IN");
    GROWING.forEach((text) => interim(text));
    expect(finals()).toEqual([]);
    interim("do");
    expect(finals()).toEqual(["that is not possible with k"]);
    interim("do you");
    interim("do you understand");
    rec.endNow();
    expect(finals()).toEqual(["that is not possible with k", "do you understand"]);
  });

  it("when the recogniser ends", () => {
    setup().start("en-IN");
    interim("you should not discuss with anyone you speak");
    rec.endNow();
    expect(finals()).toEqual(["you should not discuss with anyone you speak"]);
  });

  it("when the pause aborts recognition, before the aborted error is dropped", () => {
    const r = setup();
    r.start("en-IN");
    interim("that is not possible with k");
    r.pause();
    rec.fail("aborted");
    expect(finals()).toEqual(["that is not possible with k"]);
    rec.endNow();
    expect(finals()).toHaveLength(1);
    expect(events.some((e) => e.type === "error")).toBe(false);
  });

  it("before a real error is reported, so the words come first", () => {
    setup().start("en-IN");
    interim("pay the fine today");
    rec.fail("network");
    const kinds = events.map((e) => e.type);
    expect(kinds.indexOf("final")).toBeGreaterThan(-1);
    expect(kinds.indexOf("final")).toBeLessThan(kinds.indexOf("error"));
  });

  it("when listening stops", () => {
    const r = setup();
    r.start("en-IN");
    interim("do not tell anyone");
    r.stop();
    expect(finals()).toEqual(["do not tell anyone"]);
    rec.endNow();
    expect(finals()).toHaveLength(1);
  });

  it("when a final arrives for a later result and the pending one was skipped", () => {
    setup().start("en-IN");
    interim("pay now");
    rec.say([{ text: "earlier", final: false }, { text: "send the money", final: true }], 1);
    expect(finals()).toEqual(["pay now", "send the money"]);
  });

  it("when a new list starts with a final of its own", () => {
    setup().start("en-IN");
    interim("that is not possible with k");
    rec.say([{ text: "yes", final: true }], 0);
    expect(finals()).toEqual(["that is not possible with k", "yes"]);
  });

  it("and is reported once, the interim display cleared, through the same dedupe", () => {
    setup().start("en-IN");
    interim("hello there");
    rec.endNow();
    expect(events.at(-1)).toEqual({ type: "interim", text: "" });
    vi.advanceTimersByTime(300);
    clock = 1_000;
    rec.say([{ text: "Hello there.", final: true }]);
    expect(finals()).toEqual(["hello there"]);
    expect(events.some((e) => e.type === "duplicate")).toBe(true);
  });
});

describe("a pending interim is not a new utterance", () => {
  it("when it grows: one final at the end", () => {
    setup().start("en-IN");
    GROWING.forEach((text) => interim(text));
    expect(finals()).toEqual([]);
    rec.endNow();
    expect(finals()).toEqual(["that is not possible with k"]);
  });

  it("when it revises itself and keeps its first word", () => {
    setup().start("en-IN");
    interim("send the receipt now");
    interim("send the recipe");
    interim("send the receipt to me");
    rec.endNow();
    expect(finals()).toEqual(["send the receipt to me"]);
  });

  it("when its first word is only being spelled out", () => {
    setup().start("en-IN");
    interim("hel");
    rec.say([{ text: "hello there", final: true }]);
    expect(finals()).toEqual(["hello there"]);
  });

  it("when its own final arrives: one final, not two", () => {
    setup().start("en-IN");
    interim("you are under arrest");
    rec.say([{ text: "you are under arrest", final: true }]);
    rec.endNow();
    expect(finals()).toEqual(["you are under arrest"]);
  });

  it("when a later result in the same list rewrites its first word: a revision, not a reset", () => {
    setup().start("en-IN");
    interim("recipe for", 1);
    interim("receipt for", 1);
    rec.endNow();
    expect(finals()).toEqual(["receipt for"]);
  });

  it("when there is nothing to keep: an empty interim, or none at all", () => {
    const r = setup();
    r.start("en-IN");
    interim("   ");
    rec.endNow();
    vi.advanceTimersByTime(300);
    r.stop();
    expect(finals()).toEqual([]);
  });

  it("is forgotten after a final, so a later end adds nothing", () => {
    setup().start("en-IN");
    interim("hello");
    rec.say([{ text: "hello there", final: true }]);
    rec.endNow();
    expect(finals()).toEqual(["hello there"]);
  });
});
