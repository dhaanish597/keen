import type { AudioHub } from "../../audio/context.ts";
import { scheduleSound, type StopSound } from "../../audio/schedule.ts";
import type { SoundSpec } from "../../audio/envelope.ts";
import { intrusionToneSpec } from "../../audio/sounds.ts";
import type { SoundSetting } from "../../settings/settings-store.ts";

/** Live-station 8.4: 400 Hz sine, 0.15 s on, 4.85 s off, at most 3 repeats. */
export const TONE_ON_S = 0.15;
export const TONE_OFF_S = 4.85;
export const TONE_PERIOD_S = TONE_ON_S + TONE_OFF_S;
export const TONE_REPEATS = 3;

export type ToneEvent = Readonly<{ atS: number; spec: SoundSpec }>;

/** One entry per repeat, `atS` seconds after the first. Nothing at all when Sound is Off. */
export function planIntrusionTone(setting: SoundSetting, repeats: number = TONE_REPEATS): readonly ToneEvent[] {
  const spec = intrusionToneSpec(setting);
  if (spec.phrases.length === 0) return [];
  const count = Math.max(0, Math.min(TONE_REPEATS, Math.floor(repeats)));
  return Array.from({ length: count }, (_, index) => ({ atS: index * TONE_PERIOD_S, spec }));
}

/** Schedules the tones on the shared audio context. Does nothing while audio is locked. */
export function playIntrusionTone(hub: AudioHub | null, setting: SoundSetting): StopSound {
  if (hub === null) return () => undefined;
  const now = hub.ctx.currentTime;
  const stops = planIntrusionTone(setting).map((event) => scheduleSound(hub.ctx, hub.out, event.spec, now + event.atS));
  return () => stops.forEach((stop) => stop());
}
