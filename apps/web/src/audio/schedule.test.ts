import { describe, expect, it, vi } from "vitest";
import { GUARDIAN_KEEN_LIMITS, type SoundSpec } from "./envelope.ts";
import { scheduleSound } from "./schedule.ts";
import { intrusionToneSpec, keenSpec, lowCueSpec } from "./sounds.ts";

type Event = readonly [kind: string, value: number, at: number];
function fakeParam() {
  const events: Event[] = [];
  return {
    events,
    value: 0,
    setValueAtTime: vi.fn((v: number, t: number) => void events.push(["set", v, t])),
    linearRampToValueAtTime: vi.fn((v: number, t: number) => void events.push(["linear", v, t])),
    exponentialRampToValueAtTime: vi.fn((v: number, t: number) => void events.push(["exp", v, t])),
    cancelScheduledValues: vi.fn(),
  };
}
function fakeContext() {
  const oscillators: Array<{ type: string; frequency: ReturnType<typeof fakeParam>; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }> = [];
  const gains: Array<{ gain: ReturnType<typeof fakeParam>; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }> = [];
  const ctx = {
    currentTime: 10,
    createOscillator: vi.fn(() => {
      const osc = { type: "sine", frequency: fakeParam(), start: vi.fn(), stop: vi.fn(), connect: vi.fn(), disconnect: vi.fn() };
      oscillators.push(osc);
      return osc;
    }),
    createGain: vi.fn(() => {
      const node = { gain: fakeParam(), connect: vi.fn(), disconnect: vi.fn() };
      gains.push(node);
      return node;
    }),
  };
  return { ctx: ctx as unknown as AudioContext, oscillators, gains };
}
const out = { name: "out" } as unknown as AudioNode;

describe("scheduleSound", () => {
  it("ramps each phrase envelope: 0 at the start, 1 after the attack, 1 after the hold, 0 after the release", () => {
    const { ctx, gains } = fakeContext();
    scheduleSound(ctx, out, lowCueSpec("full"), 12);
    const envelope = gains.find((g) => g.gain.events.some((e) => e[0] === "linear"));
    expect(envelope?.gain.events).toEqual([
      ["set", 0, 12],
      ["linear", 1, 12.3],
      ["set", 1, 12.7],
      ["linear", 0, 13.3],
    ].map(([k, v, t]) => [k, v, expect.closeTo(t as number, 6)]));
  });
  it("sets the master gain from the spec and connects master to the output", () => {
    const { ctx, gains } = fakeContext();
    scheduleSound(ctx, out, lowCueSpec("full"), 12);
    expect(gains[0]?.gain.events).toEqual([["set", 0.8, 12]]);
    expect(gains[0]?.connect).toHaveBeenCalledWith(out);
  });
  it("creates one oscillator per partial at ratio times f0, with the pitch glide for the phrase", () => {
    const { ctx, oscillators } = fakeContext();
    scheduleSound(ctx, out, keenSpec("calm"), 11);
    expect(oscillators).toHaveLength(2);
    expect(oscillators.map((o) => o.type)).toEqual(["triangle", "triangle"]);
    const first = oscillators[0]?.frequency.events ?? [];
    expect(first[0]).toEqual(["set", 330, 11]);
    expect(first[1]?.[0]).toBe("exp");
    expect(first[1]?.[1]).toBeCloseTo(262, 6);
    expect(first[1]?.[2]).toBeCloseTo(11 + 0.9 + 0.6 + 1.5, 6);
    expect(oscillators[1]?.frequency.events[0]).toEqual(["set", 660, 11]);
  });
  it("starts and stops each oscillator around the phrase", () => {
    const { ctx, oscillators } = fakeContext();
    scheduleSound(ctx, out, intrusionToneSpec("full"), 20);
    expect(oscillators[0]?.start).toHaveBeenCalledWith(20);
    expect(oscillators[0]?.stop.mock.calls[0]?.[0]).toBeCloseTo(20.15 + 0.05, 6);
  });
  it("schedules every phrase of the keen at its own start", () => {
    const { ctx, oscillators } = fakeContext();
    scheduleSound(ctx, out, keenSpec("full"), 0);
    expect(oscillators.map((o) => o.start.mock.calls[0]?.[0])).toEqual([0, 0, 3.6, 3.6, 7.2, 7.2]);
  });
  it("returns a stop function that silences and disconnects, and can be called twice", () => {
    const { ctx, oscillators, gains } = fakeContext();
    const stop = scheduleSound(ctx, out, keenSpec("full"), 0);
    stop();
    stop();
    for (const osc of oscillators) {
      expect(osc.stop).toHaveBeenLastCalledWith(10);
      expect(osc.disconnect).toHaveBeenCalled();
    }
    expect(gains[0]?.disconnect).toHaveBeenCalled();
    expect(gains[0]?.gain.cancelScheduledValues).toHaveBeenCalledWith(10);
  });
  it("schedules nothing for a silent spec and returns a no-op stop", () => {
    const { ctx, oscillators } = fakeContext();
    const stop = scheduleSound(ctx, out, keenSpec("off"), 0);
    expect(oscillators).toHaveLength(0);
    expect(() => stop()).not.toThrow();
  });
  it("throws in tests for a spec that breaks its limits, before touching the context", () => {
    const { ctx } = fakeContext();
    const loud: SoundSpec = { ...keenSpec("full"), masterGain: 1, phrases: [{ ...keenSpec("full").phrases[0]!, partials: [{ ratio: 1, gain: 1 }] }] };
    expect(() => scheduleSound(ctx, out, loud, 0)).toThrow(/keen.*peak/s);
    expect(ctx.createGain).not.toHaveBeenCalled();
  });
  it("checks a keen against the guardian limits and any other sound against the station limits", () => {
    const { ctx } = fakeContext();
    const risingCue: SoundSpec = { ...lowCueSpec("full"), phrases: [{ ...lowCueSpec("full").phrases[0]!, f0EndHz: 300 }] };
    expect(() => scheduleSound(ctx, out, risingCue, 0)).not.toThrow();
    const risingKeen: SoundSpec = { ...keenSpec("calm"), phrases: [{ ...keenSpec("calm").phrases[0]!, f0EndHz: 400 }] };
    expect(() => scheduleSound(ctx, out, risingKeen, 0)).toThrow(/pitch/);
  });
  it("accepts explicit limits", () => {
    const { ctx } = fakeContext();
    expect(() => scheduleSound(ctx, out, keenSpec("full"), 0, GUARDIAN_KEEN_LIMITS)).not.toThrow();
  });
});
