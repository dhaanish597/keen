// Plays a recorded line through the shared audio context: the bundled operator clip, or the
// family's own clip from the private store. The family clip is read here and goes nowhere else.
import type { AudioHub } from "../audio/context.ts";
import { normaliseGain } from "../audio/voice-gain.ts";
import type { PrivateStore } from "../private/store.ts";
import { operatorClipUrl, type SpeakItem } from "./lines.ts";
export type ClipEnv = Readonly<{
  hub: () => AudioHub | null;
  store: PrivateStore | null;
  fetchFn: typeof fetch;
}>;
async function bytesFor(item: SpeakItem, env: ClipEnv): Promise<ArrayBuffer | string> {
  if (item.source === "family") {
    const clip = (await env.store?.getVoice("family.keen")) ?? null;
    return clip === null ? "no family clip" : await clip.arrayBuffer();
  }
  const response = await env.fetchFn(operatorClipUrl(item.lang, item.key));
  return response.ok ? await response.arrayBuffer() : "no asset";
}
async function play(item: SpeakItem, env: ClipEnv, done: (problem: string | null) => void): Promise<void> {
  const hub = env.hub();
  if (hub === null) return done("audio is locked");
  const bytes = await bytesFor(item, env);
  if (typeof bytes === "string") return done(bytes);
  const buffer = await hub.ctx.decodeAudioData(bytes);
  const source = hub.ctx.createBufferSource();
  const gain = hub.ctx.createGain();
  gain.gain.value = normaliseGain(buffer.getChannelData(0));
  source.buffer = buffer;
  source.connect(gain);
  gain.connect(hub.out);
  source.onended = () => done(null);
  source.start();
}
/** The `playClip` the line player needs. Any failure is a problem string, never a throw. */
export function createClipPlayer(env: ClipEnv): (item: SpeakItem, done: (problem: string | null) => void) => void {
  return (item, done) => {
    play(item, env, done).catch((error: unknown) => done(error instanceof Error ? error.message : "clip failed"));
  };
}
