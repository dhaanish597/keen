import { describe, expect, it } from "vitest";
import { TONE, buildToneGraph, peakDbfs } from "./tone.ts";

interface Ramp { readonly value: number; readonly time: number }

class FakeNode {
  readonly targets: unknown[] = [];
  connect(target: unknown): unknown {
    this.targets.push(target);
    return target;
  }
}
class FakeParam {
  value = 0;
  readonly sets: Ramp[] = [];
  readonly ramps: Ramp[] = [];
  setValueAtTime(value: number, time: number): void {
    this.sets.push({ value, time });
  }
  linearRampToValueAtTime(value: number, time: number): void {
    this.ramps.push({ value, time });
  }
}
class FakeOsc extends FakeNode {
  type = "square";
  frequency = new FakeParam();
  started: number | null = null;
  stopped: number | null = null;
  start(time: number): void {
    this.started = time;
  }
  stop(time: number): void {
    this.stopped = time;
  }
}
class FakeGain extends FakeNode {
  gain = new FakeParam();
}

function fakeContext() {
  const oscs: FakeOsc[] = [];
  const gains: FakeGain[] = [];
  const comps: FakeNode[] = [];
  const destination = { label: "destination" };
  const ctx = {
    currentTime: 10,
    destination,
    createOscillator: () => (oscs.push(new FakeOsc()), oscs[oscs.length - 1]),
    createGain: () => (gains.push(new FakeGain()), gains[gains.length - 1]),
    createDynamicsCompressor: () => (comps.push(new FakeNode()), comps[comps.length - 1]),
  };
  return { ctx: ctx as unknown as AudioContext, oscs, gains, comps, destination };
}

describe("tone constants", () => {
  it("is a 400 Hz tone that is on for 0.15 s", () => {
    expect(TONE.frequencyHz).toBe(400);
    expect(TONE.onSeconds).toBe(0.15);
  });
  it("has an attack of at least 10 ms", () => {
    expect(TONE.attackSeconds).toBeGreaterThanOrEqual(0.01);
  });
  it("peaks at or below -12 dBFS", () => {
    expect(peakDbfs(TONE)).toBeLessThanOrEqual(-12);
  });
  it("fits attack and release inside the on time", () => {
    expect(TONE.attackSeconds + TONE.releaseSeconds).toBeLessThan(TONE.onSeconds);
  });
});

describe("buildToneGraph", () => {
  it("routes master gain to the compressor to the destination", () => {
    const { ctx, gains, comps, destination } = fakeContext();
    buildToneGraph(ctx);
    expect(gains[0]?.targets).toEqual([comps[0]]);
    expect(comps[0]?.targets).toEqual([destination]);
    expect(gains[0]?.gain.value).toBe(TONE.masterGain);
  });
  it("plays a sine through an envelope into the master gain", () => {
    const { ctx, oscs, gains } = fakeContext();
    buildToneGraph(ctx).play(10);
    const osc = oscs[0];
    const envelope = gains[1];
    expect(osc?.type).toBe("sine");
    expect(osc?.frequency.value).toBe(400);
    expect(osc?.targets).toEqual([envelope]);
    expect(envelope?.targets).toEqual([gains[0]]);
  });
  it("starts silent, ramps up over the attack, and ends silent at 0.15 s", () => {
    const { ctx, oscs, gains } = fakeContext();
    buildToneGraph(ctx).play(10);
    const gain = gains[1]?.gain;
    expect(gain?.sets[0]).toEqual({ value: 0, time: 10 });
    expect(gain?.ramps[0]).toEqual({ value: TONE.peakGain, time: 10 + TONE.attackSeconds });
    expect(gain?.ramps[gain.ramps.length - 1]?.value).toBe(0);
    expect(gain?.ramps[gain.ramps.length - 1]?.time).toBeCloseTo(10.15);
    expect(oscs[0]?.started).toBe(10);
    expect(oscs[0]?.stopped).toBeGreaterThanOrEqual(10.15);
  });
});
