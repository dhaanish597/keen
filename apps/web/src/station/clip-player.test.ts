import { describe, expect, it, vi } from "vitest";
import { createMemoryPrivateStore } from "../private/store.ts";
import { createClipPlayer, type ClipEnv } from "./clip-player.ts";
const item = (source: "operator" | "family", key = "k") => ({ key, source, lang: "en" as const });
function env(over: Partial<ClipEnv> = {}): ClipEnv {
  const source = { buffer: null as unknown, connect: vi.fn(), start: vi.fn(function (this: { onended?: () => void }) { queueMicrotask(() => this.onended?.()); }), onended: undefined as undefined | (() => void) };
  const gain = { gain: { value: 1 }, connect: vi.fn() };
  const ctx = {
    decodeAudioData: vi.fn(async () => ({ getChannelData: () => new Float32Array([0.25, -0.5]) })),
    createBufferSource: () => source,
    createGain: () => gain,
  };
  return { hub: () => ({ ctx: ctx as never, out: {} as never }), store: createMemoryPrivateStore(), fetchFn: vi.fn(async () => new Response(new Uint8Array([1, 2]))) as never, ...over };
}
const run = (e: ClipEnv, i: ReturnType<typeof item>) => new Promise<string | null>((resolve) => createClipPlayer(e)(i, resolve));
describe("clip player", () => {
  it("plays an operator clip from its asset path through the master gain and reports done", async () => {
    const e = env();
    expect(await run(e, item("operator", "keen.card.ward"))).toBeNull();
    expect(e.fetchFn).toHaveBeenCalledWith("/voice/en/keen.card.ward.webm");
  });
  it("plays the family clip from the private store and never fetches", async () => {
    const store = createMemoryPrivateStore();
    await store.putVoice("family.keen", new Blob([new Uint8Array([1, 2, 3])]));
    const e = env({ store });
    expect(await run(e, item("family", "family.keen"))).toBeNull();
    expect(e.fetchFn).not.toHaveBeenCalled();
  });
  it("reports a problem when audio is locked, the clip is missing or cannot decode", async () => {
    expect(await run(env({ hub: () => null }), item("operator"))).toMatch(/locked/);
    expect(await run(env(), item("family", "family.keen"))).toMatch(/no family/);
    const bad = env({ fetchFn: (async () => new Response("", { status: 404 })) as never });
    expect(await run(bad, item("operator"))).toMatch(/asset/);
  });
});
