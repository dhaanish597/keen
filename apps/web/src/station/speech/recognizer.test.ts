import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRecognizer, type RecognizerEvent } from "./recognizer.ts";

class FakeRecognition extends EventTarget {
  lang = "";
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: ((ev: Event) => void) | null = null;
  onend: ((ev: Event) => void) | null = null;
  onerror: ((ev: SpeechRecognitionErrorEvent) => void) | null = null;
  onresult: ((ev: SpeechRecognitionEvent) => void) | null = null;
  starts = 0;
  aborts = 0;
  stops = 0;
  running = false;
  start(): void {
    if (this.running) throw new Error("InvalidStateError");
    this.running = true;
    this.starts += 1;
  }
  stop(): void {
    this.stops += 1;
  }
  abort(): void {
    this.aborts += 1;
  }
  endNow(): void {
    this.running = false;
    this.onend?.(new Event("end"));
  }
  say(parts: readonly { text: string; final: boolean; confidence?: number }[], resultIndex = 0): void {
    const results = parts.map((p) => Object.assign([{ transcript: p.text, confidence: p.confidence ?? 0.9 }], { isFinal: p.final }));
    this.onresult?.({ resultIndex, results } as unknown as SpeechRecognitionEvent);
  }
  fail(error: string): void {
    this.onerror?.({ error, message: "" } as unknown as SpeechRecognitionErrorEvent);
  }
}

let rec: FakeRecognition;
let events: RecognizerEvent[];
let clock: number;

function setup() {
  return createRecognizer({
    create: () => (rec = new FakeRecognition()),
    now: () => clock,
    onEvent: (event) => events.push(event),
  });
}
const types = () => events.map((e) => e.type);
const finals = () => events.filter((e) => e.type === "final").map((e) => (e.type === "final" ? e.text : ""));

beforeEach(() => {
  vi.useFakeTimers();
  events = [];
  clock = 0;
});
afterEach(() => vi.useRealTimers());

describe("createRecognizer", () => {
  it("configures continuous recognition with interim results in the chosen language", () => {
    setup().start("hi-IN");
    expect(rec.continuous).toBe(true);
    expect(rec.interimResults).toBe(true);
    expect(rec.lang).toBe("hi-IN");
    expect(rec.starts).toBe(1);
  });

  it("reports interim text and clears it when a final arrives", () => {
    setup().start("en-IN");
    rec.say([{ text: "hel", final: false }]);
    rec.say([{ text: "hello", final: true }]);
    const interims = events.filter((e) => e.type === "interim").map((e) => (e.type === "interim" ? e.text : ""));
    expect(interims).toEqual(["hel", ""]);
    expect(finals()).toEqual(["hello"]);
  });

  it("restarts after end while listening and counts restarts", () => {
    setup().start("en-IN");
    rec.endNow();
    vi.advanceTimersByTime(300);
    expect(rec.starts).toBe(2);
    rec.endNow();
    vi.advanceTimersByTime(300);
    expect(rec.starts).toBe(3);
    const counts = events.filter((e) => e.type === "restart").map((e) => (e.type === "restart" ? e.count : 0));
    expect(counts).toEqual([1, 2]);
  });

  it("drops a final repeated across a restart", () => {
    setup().start("en-IN");
    rec.say([{ text: "Hello there", final: true }]);
    rec.endNow();
    vi.advanceTimersByTime(300);
    clock = 1_000;
    rec.say([{ text: "hello there.", final: true }]);
    expect(finals()).toEqual(["Hello there"]);
    expect(types()).toContain("duplicate");
  });

  it("keeps a repeat that comes after the dedupe window", () => {
    setup().start("en-IN");
    rec.say([{ text: "yes", final: true }]);
    clock = 60_000;
    rec.say([{ text: "yes", final: true }]);
    expect(finals()).toEqual(["yes", "yes"]);
  });

  it("logs no-speech and keeps listening", () => {
    setup().start("en-IN");
    rec.fail("no-speech");
    rec.endNow();
    vi.advanceTimersByTime(2_000);
    expect(events.some((e) => e.type === "error" && e.code === "no-speech")).toBe(true);
    expect(rec.starts).toBe(2);
  });

  it("waits longer before restarting after an error, so a failing service is not hammered", () => {
    setup().start("en-IN");
    rec.fail("network");
    rec.endNow();
    vi.advanceTimersByTime(300);
    expect(rec.starts).toBe(1);
    vi.advanceTimersByTime(1_500);
    expect(rec.starts).toBe(2);
  });

  it.each(["not-allowed", "service-not-allowed", "audio-capture"])("stops for good on %s", (code) => {
    setup().start("en-IN");
    rec.fail(code);
    rec.endNow();
    vi.advanceTimersByTime(5_000);
    expect(rec.starts).toBe(1);
    expect(events[events.length - 1]).toMatchObject({ type: "state", state: "stopped" });
  });

  it("stop() ends the session and does not restart", () => {
    const r = setup();
    r.start("en-IN");
    r.stop();
    expect(rec.stops).toBe(1);
    rec.endNow();
    vi.advanceTimersByTime(5_000);
    expect(rec.starts).toBe(1);
    expect(events[events.length - 1]).toMatchObject({ type: "state", state: "stopped" });
  });

  it("pause aborts recognition and resume starts it once after end, without counting a restart", () => {
    const r = setup();
    r.start("en-IN");
    r.pause();
    expect(rec.aborts).toBe(1);
    rec.fail("aborted");
    rec.endNow();
    vi.advanceTimersByTime(5_000);
    expect(rec.starts).toBe(1);
    r.resume();
    expect(rec.starts).toBe(2);
    expect(events.some((e) => e.type === "error")).toBe(false);
    expect(events.some((e) => e.type === "restart")).toBe(false);
  });

  it("resume before the old session has ended waits for end, then starts once", () => {
    const r = setup();
    r.start("en-IN");
    r.pause();
    r.resume();
    expect(rec.starts).toBe(1);
    rec.endNow();
    vi.advanceTimersByTime(300);
    expect(rec.starts).toBe(2);
    expect(events.some((e) => e.type === "restart")).toBe(false);
  });

  it("surfaces a start() failure as an error and stops", () => {
    const r = setup();
    r.start("en-IN");
    rec.endNow();
    rec.running = true;
    vi.advanceTimersByTime(300);
    expect(events.some((e) => e.type === "error" && e.code === "start-failed")).toBe(true);
    expect(events[events.length - 1]).toMatchObject({ type: "state", state: "stopped" });
  });
});
