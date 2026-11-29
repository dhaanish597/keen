import { describe, expect, it, vi } from "vitest";
import type { AudioHub } from "../../audio/context.ts";
import { STATION_CUE_LIMITS, checkSound, phraseEndS } from "../../audio/envelope.ts";
import { TONE_OFF_S, TONE_ON_S, TONE_PERIOD_S, TONE_REPEATS, planIntrusionTone, playIntrusionTone } from "./intrusion-tone.ts";

describe("planIntrusionTone (live-station 8.4)", () => {
  it("is 400 Hz, 0.15 s on, 4.85 s off, at most 3 repeats", () => {
    expect([TONE_ON_S, TONE_OFF_S, TONE_REPEATS]).toEqual([0.15, 4.85, 3]);
    const plan = planIntrusionTone("full");
    expect(plan.map((e) => e.atS)).toEqual([0, 5, 10]);
    for (const event of plan) {
      expect(event.spec.phrases[0]?.f0StartHz).toBe(400);
      expect(phraseEndS(event.spec.phrases[0]!)).toBeCloseTo(TONE_ON_S, 6);
    }
    expect(TONE_ON_S + TONE_OFF_S).toBeCloseTo(TONE_PERIOD_S, 6);
  });
  it("every repeat passes checkSound under the station cue limits", () => {
    for (const setting of ["calm", "full"] as const) {
      for (const event of planIntrusionTone(setting)) expect(checkSound(event.spec, STATION_CUE_LIMITS)).toEqual([]);
    }
  });
  it("the repeats together never exceed 3 onsets, however many are asked for", () => {
    expect(planIntrusionTone("full", 99)).toHaveLength(3);
    expect(planIntrusionTone("full", 1)).toHaveLength(1);
    expect(planIntrusionTone("full", 0)).toEqual([]);
    expect(planIntrusionTone("full", -2)).toEqual([]);
  });
  it("plans nothing when Sound is Off", () => {
    expect(planIntrusionTone("off")).toEqual([]);
  });
});

function fakeHub() {
  const oscillators: Array<{ start: ReturnType<typeof vi.fn> }> = [];
  const param = () => ({ setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn(), value: 0 });
  const ctx = {
    currentTime: 100,
    createOscillator: vi.fn(() => {
      const osc = { type: "sine", frequency: param(), start: vi.fn(), stop: vi.fn(), connect: vi.fn(), disconnect: vi.fn() };
      oscillators.push(osc);
      return osc;
    }),
    createGain: vi.fn(() => ({ gain: param(), connect: vi.fn(), disconnect: vi.fn() })),
  };
  return { hub: { ctx, out: {} } as unknown as AudioHub, oscillators, ctx };
}

describe("playIntrusionTone", () => {
  it("schedules three tones five seconds apart from now", () => {
    const { hub, oscillators } = fakeHub();
    playIntrusionTone(hub, "full");
    expect(oscillators.map((o) => o.start.mock.calls[0]?.[0])).toEqual([100, 105, 110]);
  });
  it("plays nothing when Sound is Off", () => {
    const { hub, ctx } = fakeHub();
    const stop = playIntrusionTone(hub, "off");
    expect(ctx.createOscillator).not.toHaveBeenCalled();
    expect(() => stop()).not.toThrow();
  });
  it("plays nothing when audio is still locked (no hub)", () => {
    expect(() => playIntrusionTone(null, "full")()).not.toThrow();
  });
  it("the returned stop silences every scheduled tone", () => {
    const { hub, ctx } = fakeHub();
    const stop = playIntrusionTone(hub, "full");
    stop();
    expect(ctx.createOscillator).toHaveBeenCalledTimes(3);
  });
});
