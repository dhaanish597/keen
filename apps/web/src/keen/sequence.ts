// What the station does when the keen fires (the-keen 4): a plan of steps, built purely, then run.
// Recognition is paused and resumed by `stationStep` around the whole job, not here, so the plan
// has no pause or resume steps. The secret word is never an input: no line can contain it.
import type { Lang } from "@keen/engine";
import { phraseEndS, type SoundSpec } from "../audio/envelope.ts";
import { lowCueSpec } from "../audio/sounds.ts";
import type { SoundSetting } from "../settings/settings-store.ts";
import { resolveLine, type SpeakItem, type VoiceManifest } from "../station/lines.ts";
import type { VoiceLike } from "../station/speech/voices.ts";
export const KEEN_MAX_MS = 30_000;
export const VIBRATE_MS = 400;
export type KeenStep =
  | Readonly<{ kind: "vibrate"; ms: typeof VIBRATE_MS }>
  | Readonly<{ kind: "cue"; spec: SoundSpec }>
  | Readonly<{ kind: "line"; item: SpeakItem }>;
export type PlanInput = Readonly<{
  sound: SoundSetting;
  hasFamilyVoice: boolean;
  hasSecretWord: boolean;
  lang: Lang;
  manifest: VoiceManifest;
  voices: readonly VoiceLike[];
  canVibrate: boolean;
}>;
export function planKeenSequence(input: PlanInput): readonly KeenStep[] {
  const line = (key: string): KeenStep => ({ kind: "line", item: resolveLine(key, input.lang, input.manifest, input.voices) });
  const voice: KeenStep = input.hasFamilyVoice
    ? { kind: "line", item: { key: "family.keen", source: "family", lang: input.lang } }
    : line("keen.voice.fallback");
  const loud = input.sound !== "off";
  return [
    ...(loud && input.canVibrate ? [{ kind: "vibrate", ms: VIBRATE_MS } as const] : []),
    ...(loud ? [{ kind: "cue", spec: lowCueSpec(input.sound) } as const] : []),
    voice,
    line(input.hasSecretWord ? "keen.card.rite.secret" : "keen.card.rite.callback"),
    line("keen.card.ward"),
  ];
}
export type RunDeps = Readonly<{
  now: () => number;
  vibrate: (ms: number) => void;
  /** Schedules the cue and resolves when it has ended. */
  playCue: (spec: SoundSpec) => Promise<void>;
  playLine: (item: SpeakItem) => Promise<"done" | "failed">;
}>;
/** Runs the plan in order. A line that would start after 30 s is skipped; a failed line is not retried. */
export async function runKeenSequence(steps: readonly KeenStep[], deps: RunDeps): Promise<void> {
  const started = deps.now();
  for (const step of steps) {
    if (step.kind === "vibrate") deps.vibrate(step.ms);
    else if (deps.now() - started >= KEEN_MAX_MS) continue;
    else if (step.kind === "cue") await deps.playCue(step.spec);
    else await deps.playLine(step.item);
  }
}
/** How long a cue sounds, for callers that wait on it. */
export const cueDurationMs = (spec: SoundSpec): number => Math.ceil(Math.max(0, ...spec.phrases.map(phraseEndS)) * 1000);
