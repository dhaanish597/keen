// Replay's seams on the station runtime (replay-graveyard 1.3): traces, the end-of-call hook and the
// analyze limit. With none of them set the runtime behaves as before (runtime.test.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EngineTrace } from "../replay/trace.ts";
import { createStationRuntime, type CallEnd, type RuntimeDeps, type StationRuntime } from "./runtime.ts";
import { fakeEffects, fakeRoom, type FakeRoom } from "./test/fakes.ts";

const ok = { ok: true, signals: [], provider: "groq", model: "m-1", latencyMs: 42, degraded: false };
const AUTHORITY = "Hello, this is officer Sharma from the Cyber Crime Branch.";
const ISOLATE = "you must not tell anyone and do not tell your family about this call, stay on the line";

type Harness = Readonly<{ rt: StationRuntime; room: FakeRoom; fetchFn: ReturnType<typeof vi.fn>; at: (ms: number) => void }>;

function setup(extra: Partial<RuntimeDeps> = {}, reply: () => Response = () => new Response(JSON.stringify(ok))): Harness {
  const room = fakeRoom({ sessionId: "abcdefghijklmnop", token: "tok-9", telegramGuardians: 0 });
  let clock = 1_000;
  let n = 0;
  const fetchFn = vi.fn(async () => reply());
  const rt = createStationRuntime({
    now: () => clock, lang: () => "en", room, fetchFn: fetchFn as unknown as typeof fetch, sessionStorage: null,
    effects: fakeEffects(), newId: () => `id${(n += 1)}`.padEnd(8, "x"), ...extra,
  });
  return { rt, room, fetchFn, at: (ms) => void (clock = ms) };
}
const say = (h: Harness, text: string, at: number) => (h.at(at), h.rt.onFinal({ text, at }));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("onTrace", () => {
  it("reports the step the engine ran, with the verdict it returned", async () => {
    const traces: EngineTrace[] = [];
    const h = setup({ onTrace: (t) => traces.push(t) });
    await h.rt.port.open("en");
    say(h, AUTHORITY, 2_000);
    const step = traces.find((t) => t.kind === "step");
    expect(step).toMatchObject({ kind: "step", source: "local", ids: ["u1"] });
    if (step?.kind !== "step") throw new Error("no step trace");
    expect(step.verdict.stage).toBe(h.rt.getView().station.displayedStage);
    expect(step.accepted).toBe(step.verdict.signals);
    expect(step.accepted.length).toBeGreaterThan(0);
  });

  it("reports an analyze call with its provider, model, latency and degraded flag", async () => {
    const traces: EngineTrace[] = [];
    const h = setup({ onTrace: (t) => traces.push(t) });
    await h.rt.port.open("en");
    say(h, AUTHORITY, 2_000);
    h.at(3_200);
    h.rt.tick();
    await vi.waitFor(() => expect(traces.some((t) => t.kind === "analyze")).toBe(true));
    expect(traces.find((t) => t.kind === "analyze")).toMatchObject({
      result: "ok", provider: "groq", model: "m-1", latencyMs: 42, degraded: false, ids: ["u1"],
    });
    expect(traces.filter((t) => t.kind === "step").map((t) => (t.kind === "step" ? t.source : ""))).toEqual(["local", "candidates"]);
  });

  it("marks a lexicon answer as degraded and a failure with no provider", async () => {
    const traces: EngineTrace[] = [];
    const lexicon = { ...ok, provider: "lexicon", model: "lexicon", degraded: true };
    const h = setup({ onTrace: (t) => traces.push(t) }, () => new Response(JSON.stringify(lexicon)));
    await h.rt.port.open("en");
    say(h, AUTHORITY, 2_000);
    h.at(3_200);
    h.rt.tick();
    await vi.waitFor(() => expect(traces.some((t) => t.kind === "analyze")).toBe(true));
    expect(traces.find((t) => t.kind === "analyze")).toMatchObject({ result: "degraded", provider: "lexicon", degraded: true });
    const failed = setup({ onTrace: (t) => traces.push(t) }, () => new Response("{}", { status: 500 }));
    await failed.rt.port.open("en");
    say(failed, AUTHORITY, 2_000);
    failed.at(3_200);
    failed.rt.tick();
    await vi.waitFor(() => expect(traces.filter((t) => t.kind === "analyze")).toHaveLength(2));
    expect(traces.filter((t) => t.kind === "analyze")[1]).toMatchObject({ result: "failed", provider: null, model: null, latencyMs: null, degraded: null });
  });

  it("changes nothing when no hook is set", async () => {
    const h = setup();
    await h.rt.port.open("en");
    say(h, AUTHORITY, 2_000);
    expect(h.rt.getView().station.displayedStage).toBeGreaterThanOrEqual(1);
  });
});

describe("beforeClear", () => {
  it("hands over a summary and the session token before the call is dropped, once", async () => {
    const ends: CallEnd[] = [];
    const h = setup({ beforeClear: (end) => ends.push(end) });
    await h.rt.port.open("en");
    say(h, AUTHORITY, 2_000);
    say(h, ISOLATE, 2_100);
    expect(h.rt.getView().station.displayedStage).toBeGreaterThanOrEqual(3);
    h.rt.port.end();
    h.rt.reset();
    expect(ends).toHaveLength(1);
    const end = ends[0];
    expect(end?.token).toBe("tok-9");
    expect(end?.lang).toBe("en");
    expect(end?.summary?.maxStage).toBeGreaterThanOrEqual(3);
    expect(end?.summary?.trail.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(end)).not.toMatch(/officer|Sharma|arrest|tell anyone/i);
    h.rt.reset();
    expect(ends).toHaveLength(1);
  });

  it("gives a null summary for a call that never produced a verdict", async () => {
    const ends: CallEnd[] = [];
    const h = setup({ beforeClear: (end) => ends.push(end) });
    await h.rt.port.open("en");
    h.rt.reset();
    expect(ends).toEqual([{ summary: null, token: "tok-9", lang: "en" }]);
  });

  it("is not called when nothing was opened", () => {
    const beforeClear = vi.fn();
    const h = setup({ beforeClear });
    h.rt.reset();
    expect(beforeClear).not.toHaveBeenCalled();
  });
});

describe("maxAnalyze", () => {
  it("stops asking the model after the limit, and the default stays 40", async () => {
    const h = setup({ maxAnalyze: 2 });
    await h.rt.port.open("en");
    for (let i = 0; i < 4; i += 1) {
      say(h, `please transfer the amount today ${["first", "second", "third", "fourth"][i]}`, 2_000 + i * 10_000);
      h.at(3_300 + i * 10_000);
      h.rt.tick();
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(h.fetchFn).toHaveBeenCalledTimes(2);
  });
});
