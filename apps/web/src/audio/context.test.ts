import { describe, expect, it, vi } from "vitest";
import { MASTER_COMPRESSOR, createAudioHubStore, type AudioHubDeps } from "./context.ts";

function fakeContext() {
  const connections: string[] = [];
  const node = (name: string) => ({
    name,
    connect: vi.fn((to: { name?: string }) => void connections.push(`${name}>${to.name ?? "?"}`)),
    gain: { value: 1 },
    threshold: { value: 0 },
    knee: { value: 0 },
    ratio: { value: 0 },
    attack: { value: 0 },
    release: { value: 0 },
  });
  const ctx = {
    state: "suspended" as "suspended" | "running",
    destination: { name: "destination" },
    resume: vi.fn(async () => {
      ctx.state = "running";
    }),
    createGain: vi.fn(() => node("master")),
    createDynamicsCompressor: vi.fn(() => node("compressor")),
  };
  return { ctx, connections };
}
function deps(over: Partial<AudioHubDeps> = {}) {
  const fake = fakeContext();
  const create = vi.fn(() => fake.ctx as unknown as AudioContext);
  const all: AudioHubDeps = { create, isUserActive: () => true, ...over };
  return { ...fake, create, all };
}

describe("shared audio hub", () => {
  it("has no context before anyone unlocks audio", () => {
    const d = deps();
    const store = createAudioHubStore(d.all);
    expect(store.get()).toBeNull();
    expect(d.create).not.toHaveBeenCalled();
  });
  it("creates and resumes the context inside a user gesture, wired master gain then compressor", async () => {
    const d = deps();
    const store = createAudioHubStore(d.all);
    const hub = await store.unlock();
    expect(hub).not.toBeNull();
    expect(d.ctx.resume).toHaveBeenCalledTimes(1);
    expect(d.connections).toEqual(["master>compressor", "compressor>destination"]);
    expect(store.get()).toBe(hub);
  });
  it("does not create a context outside a gesture", async () => {
    const d = deps({ isUserActive: () => false });
    const store = createAudioHubStore(d.all);
    expect(await store.unlock()).toBeNull();
    expect(d.create).not.toHaveBeenCalled();
    expect(store.get()).toBeNull();
  });
  it("shares one context between the station and the séance, resuming it if it was suspended again", async () => {
    const d = deps();
    const store = createAudioHubStore(d.all);
    const first = await store.unlock();
    d.ctx.state = "suspended";
    const second = await store.unlock();
    expect(second).toBe(first);
    expect(d.create).toHaveBeenCalledTimes(1);
    expect(d.ctx.resume).toHaveBeenCalledTimes(2);
  });
  it("lets an existing running context be reused outside a gesture", async () => {
    let active = true;
    const d = deps({ isUserActive: () => active });
    const store = createAudioHubStore(d.all);
    const first = await store.unlock();
    active = false;
    expect(await store.unlock()).toBe(first);
  });
  it("returns null, without throwing, when the browser has no audio or resume fails", async () => {
    const none = createAudioHubStore({ create: () => { throw new Error("no audio"); }, isUserActive: () => true });
    expect(await none.unlock()).toBeNull();
    const d = deps();
    d.ctx.resume.mockRejectedValueOnce(new Error("blocked"));
    expect(await createAudioHubStore(d.all).unlock()).toBeNull();
  });
  it("sets a gentle compressor, not a hard limiter", async () => {
    const d = deps();
    await createAudioHubStore(d.all).unlock();
    expect(MASTER_COMPRESSOR.ratio).toBeLessThanOrEqual(8);
    expect(MASTER_COMPRESSOR.thresholdDb).toBeLessThan(0);
  });
});
