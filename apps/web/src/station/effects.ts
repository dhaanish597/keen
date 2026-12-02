// The browser half of the runtime: speaking a cut-in or prompt (operator clip, speech synthesis or
// text), the intrusion tone, and the keen sequence. Recognition is paused and resumed by
// `stationStep`, so the line player here gets a recognition that does nothing.
import type { Lang } from "@keen/engine";
import type { AudioHub } from "../audio/context.ts";
import { scheduleSound } from "../audio/schedule.ts";
import type { PrivateStore } from "../private/store.ts";
import type { SoundSetting } from "../settings/settings-store.ts";
import { createClipPlayer } from "./clip-player.ts";
import type { LineSource, SpeechJob } from "./core/station-step.ts";
import { playIntrusionTone } from "./audio/intrusion-tone.ts";
import { cueDurationMs, planKeenSequence, runKeenSequence } from "../keen/sequence.ts";
import { playLine, resolveLine, type LineDeps, type VoiceManifest } from "./lines.ts";
import type { StationEffects } from "./runtime.ts";
import type { SpeechActivity } from "./speech/speech-activity.ts";
import { waitForVoices } from "./speech/voice-ready.ts";
const TONE_WAIT_MS = 400;
const nothing = (): void => undefined;
export type BrowserEffectsDeps = Readonly<{
  recognition: Readonly<{ pause(): void; resume(): void }>;
  lang: () => Lang;
  sound: () => SoundSetting;
  text: (key: string) => string;
  manifest: () => VoiceManifest;
  hub: () => AudioHub | null;
  store: () => PrivateStore | null;
  fetchFn: typeof fetch;
  synth: SpeechSynthesis | null;
  now: () => number;
  onSpeaking: (activity: SpeechActivity) => void;
  vibrate: ((ms: number) => void) | null;
}>;
class BrowserEffects implements StationEffects {
  private readonly d: BrowserEffectsDeps;
  constructor(deps: BrowserEffectsDeps) {
    this.d = deps;
  }
  pauseRecognition = (): void => this.d.recognition.pause();
  resumeRecognition = (): void => this.d.recognition.resume();

  /** Android fills its voice list late: a line waits for it (up to 1,500 ms) before it picks a voice. */
  private voices = (): Promise<readonly SpeechSynthesisVoice[]> => waitForVoices(this.d.synth);

  private lineDeps(voices: readonly SpeechSynthesisVoice[]): LineDeps {
    const d = this.d;
    return {
      recognition: { pause: nothing, resume: nothing },
      text: d.text,
      now: d.now,
      synth: d.synth,
      voices,
      makeUtterance: (text, lang, voice) => {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = lang;
        if (voice) utterance.voice = voice;
        return utterance;
      },
      playClip: createClipPlayer({ hub: d.hub, store: d.store(), fetchFn: d.fetchFn }),
      onSpeaking: d.onSpeaking,
    };
  }

  private async line(key: string): Promise<LineSource> {
    const hasClip = this.d.manifest()[this.d.lang()].includes(key);
    // An operator clip comes first and needs no voice, so it never waits for the voice list.
    const voices = hasClip ? [] : await this.voices();
    const item = resolveLine(key, this.d.lang(), this.d.manifest(), voices);
    await playLine(item, this.lineDeps(voices));
    return item.source;
  }

  private tone(): Promise<void> {
    playIntrusionTone(this.d.hub(), this.d.sound());
    return new Promise((resolve) => setTimeout(resolve, TONE_WAIT_MS));
  }

  private async keen(): Promise<void> {
    const d = this.d;
    const store = d.store();
    const voices = await this.voices();
    const [voice, secret] = store ? await Promise.all([store.getVoice("family.keen"), store.getSecret()]) : [null, { has: false }];
    const steps = planKeenSequence({
      sound: d.sound(), hasFamilyVoice: voice !== null, hasSecretWord: secret.has, lang: d.lang(),
      manifest: d.manifest(), voices, canVibrate: d.vibrate !== null,
    });
    await runKeenSequence(steps, {
      now: d.now,
      vibrate: (ms) => d.vibrate?.(ms),
      playCue: (spec) => this.cue(spec),
      playLine: (item) => playLine(item, this.lineDeps(voices)),
    });
  }

  private cue(spec: Parameters<typeof scheduleSound>[2]): Promise<void> {
    const hub = this.d.hub();
    if (hub !== null) scheduleSound(hub.ctx, hub.out, spec, hub.ctx.currentTime);
    return new Promise((resolve) => setTimeout(resolve, hub === null ? 0 : cueDurationMs(spec)));
  }

  async speak(job: SpeechJob): Promise<LineSource | void> {
    if (job.kind === "tone") return this.tone();
    if (job.kind === "keen") return this.keen();
    return this.line(job.key);
  }
}
export const createBrowserEffects = (deps: BrowserEffectsDeps): StationEffects => new BrowserEffects(deps);
