// When the guardian keen opens and sounds on a séance (the-keen R1.3, R7, property P33). Pure.
// The Hang up now button does not live here: it goes through the séance's one hang-up gate (D56).
import { keenSpec, type SoundSetting } from "../audio/sounds.ts";
import type { SoundSpec } from "../audio/envelope.ts";
export type SeanceKeenState = Readonly<{
  sessionId: string; fired: boolean; open: boolean; soundPending: boolean; audioUnlocked: boolean;
}>;
export type SeanceKeenEvent =
  | Readonly<{ kind: "trigger" }>
  | Readonly<{ kind: "audio_unlocked" }>
  | Readonly<{ kind: "closed" }>;
export type SeanceKeenOut = Readonly<{ state: SeanceKeenState; play: SoundSpec | null }>;
export function initialKeenState(sessionId: string): SeanceKeenState {
  return { sessionId, fired: false, open: false, soundPending: false, audioUnlocked: false };
}
function onTrigger(s: SeanceKeenState, sound: SoundSetting): SeanceKeenOut {
  if (s.fired) return { state: s, play: null };
  const audible = sound !== "off";
  const play = audible && s.audioUnlocked ? keenSpec(sound) : null;
  return { state: { ...s, fired: true, open: true, soundPending: audible && !s.audioUnlocked }, play };
}
function onUnlock(s: SeanceKeenState, sound: SoundSetting): SeanceKeenOut {
  const play = s.soundPending && s.open ? keenSpec(sound) : null;
  return { state: { ...s, audioUnlocked: true, soundPending: false }, play };
}
export function seanceKeenStep(s: SeanceKeenState, e: SeanceKeenEvent, sound: SoundSetting): SeanceKeenOut {
  switch (e.kind) {
    case "trigger": return onTrigger(s, sound);
    case "audio_unlocked": return onUnlock(s, sound);
    case "closed": return { state: s.open ? { ...s, open: false, soundPending: false } : s, play: null };
  }
}
