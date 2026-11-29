# Design: The keen

## Overview

The keen has one shared card and two sound paths. `KeenCard` renders the mourning card for the
station and the séance with different lines and actions. Its only close path is the pure hold
reducer `holdStep`. Sounds are data: every cue is a `SoundSpec` of envelope phrases, checked by
pure functions before an adapter schedules it on Web Audio, so the level rules are proved in
tests rather than by ear. The station's keen sequence is a pure plan of steps that
`stationStep` (live-station) starts at most once per session. Family recordings and the secret
word sit behind one small IndexedDB store on the station, which nothing else imports.

## Architecture

```
station:  engine "keen" ─▶ stationStep (live-station) ─ keen.fired? ─▶ effect start_keen(plan)
            plan = planKeenSequence(sound, family voice?, secret word?, lines)
            ─▶ pause ─▶ cue (lowCueSpec) ─▶ family.keen blob | keen.voice.fallback ─▶ rite ─▶ ward ─▶ resume
          KeenCard(station lines) ─ holdStep ─▶ close ─▶ persist keen.closed
séance:   verdict.keen | alert stage 5 ─▶ seanceKeenStep ─ first? ─▶ KeenCard(guardian lines, Hang up now)
            ─▶ scheduleSound(keenSpec(setting)) on the unlocked AudioContext
setup:    RecordStep ─▶ recorder (MediaRecorder) ─▶ private store (IndexedDB) ◀─ SecretWordStep
pipeline: final ─▶ maskSecretWord(word) ─▶ live-station pipeline
```

| File | Role |
|---|---|
| `apps/web/src/audio/context.ts` | Shared `AudioContext`, master gain and compressor, created on a user gesture (moved here from live-station's `station/audio/`) |
| `apps/web/src/audio/envelope.ts` | Pure `SoundSpec` types, `peakDbfs`, `checkSound`, limits |
| `apps/web/src/audio/sounds.ts` | Pure `keenSpec`, `lowCueSpec`, `intrusionToneSpec` |
| `apps/web/src/audio/schedule.ts` | Adapter: schedules a checked spec on an `AudioContext` |
| `apps/web/src/audio/voice-gain.ts` | Pure peak normalisation for recorded clips |
| `apps/web/src/keen/{KeenCard.tsx,hold.ts,useHold.ts}` | Shared card, hold reducer, hook |
| `apps/web/src/keen/{sequence,keen-flags}.ts` | Pure station plan and persisted flags |
| `apps/web/src/seance/{seance-keen.ts,SeanceKeen.tsx}` | Séance trigger state and card wiring |
| `apps/web/src/private/{store,recorder,mask}.ts` | IndexedDB store, MediaRecorder wrapper, secret-word mask |
| `apps/web/src/setup/{RecordStep,SecretWordStep}.tsx` | Setup steps (hosted by live-station's `SetupFlow`) |
| `apps/web/src/settings/SoundSetting.tsx` | Calm, Full, Off with the off note |

## Components and Interfaces

```ts
// audio/envelope.ts
export type Phrase = Readonly<{ startS: number; attackS: number; holdS: number; releaseS: number;
  partials: readonly Readonly<{ ratio: number; gain: number }>[];     // summed gain = phrase peak
  f0StartHz: number; f0EndHz: number; wave: "sine" | "triangle" }>;
export type SoundSpec = Readonly<{ id: string; masterGain: number; phrases: readonly Phrase[] }>;
export type SoundLimits = Readonly<{ peakDbfs: number; minAttackS: number; firstAttackS: number;
  maxDurationS: number; maxPhrases: number; pitchMayRise: boolean }>;
export const STATION_CUE_LIMITS: SoundLimits;   // −12 dBFS, 0.01 s, 0.01 s, 3 s, 3, true
export const GUARDIAN_KEEN_LIMITS: SoundLimits; // −10 dBFS, 0.01 s, 0.8 s, 12 s, 3, false
export function peakDbfs(spec: SoundSpec): number;     // 20·log10(max phrase Σ partial gain × master)
export function checkSound(spec: SoundSpec, limits: SoundLimits): readonly string[];  // [] when valid
```
`peakDbfs` is an upper bound: summed partial amplitudes before the compressor, which only lowers
the level. `checkSound` also rejects phrase onsets closer than 1/3 s (no more than 3 per second)
and any phrase whose `f0EndHz > f0StartHz` when `pitchMayRise` is false.

```ts
// audio/sounds.ts — numbers here are starting values; tests pin the limits, not the values
export type SoundSetting = "calm" | "full" | "off";
export function keenSpec(setting: SoundSetting): SoundSpec;
// full: 3 phrases at 0, 3.6, 7.2 s; each attack 0.9 s, hold 0.6 s, release 1.5 s; triangle,
//       f0 330 → 262 Hz, partials 1× (0.24) and 2× (0.06); master 0.8 → about −12.4 dBFS
// calm: the first phrase only; off: no phrases
export function lowCueSpec(setting: SoundSetting): SoundSpec;
// full: one sine phrase, f0 196 Hz, attack 0.3 s, hold 0.4 s, release 0.6 s, gain 0.25 → −14 dBFS
// calm: −6 dB; off: no phrases
export function intrusionToneSpec(setting: SoundSetting): SoundSpec;   // 400 Hz, 0.15 s, attack 0.02 s
// audio/schedule.ts
export function scheduleSound(ctx: AudioContext, out: AudioNode, spec: SoundSpec, at: number): () => void;
// throws in development if checkSound(spec, …) is not empty; returns a stop function
// audio/voice-gain.ts
export const VOICE_PEAK_DBFS = -6;
export function normaliseGain(samples: Float32Array): number;   // gain so the clip peaks at −6 dBFS, ≤ 4×
```

```ts
// keen/hold.ts (pure)
export const HOLD_MS = 2_000;
export type HoldState = Readonly<{ pressedAt: number | null; done: boolean }>;
export type HoldEvent = Readonly<{ kind: "down" | "up" | "cancel" | "tick"; at: number }>;
export function holdStep(s: HoldState, e: HoldEvent): HoldState;
export function holdProgress(s: HoldState, now: number): number;   // 0..1
```
`down` starts a press only when none is active. `tick` or `up` at `at − pressedAt ≥ 2000` while
pressed sets `done`; `up` or `cancel` earlier clears `pressedAt`. `done` never turns false. Inputs
map as: `pointerdown` → down; `pointerup` → up; `pointercancel`, `pointerleave`, `blur`,
`visibilitychange` hidden → cancel; `keydown` Enter or Space without `repeat` → down; `keyup` →
up; a 50 ms interval while pressed → tick. `useHold` calls `onComplete` once when `done` flips.

```tsx
// keen/KeenCard.tsx
export type KeenCardProps = Readonly<{ headlineKey: string; lineKeys: readonly [string, string];
  params?: Readonly<Record<string, string>>; secondaryLabelKey?: string;
  action: Readonly<{ labelKey: string; kind: "hold_close" | "press"; onActivate: () => void }>;
  onClose: () => void }>;
```
The station passes `action.kind = "hold_close"`. The séance passes **Hang up now** as a `press`
action and closes through a separate hold area under it, so the guardian's one action stays one
tap. The card uses `role="alertdialog"`, `aria-modal="true"`, `aria-labelledby`,
`aria-describedby`, a focus trap, and moves focus to the action on open.

```ts
// keen/keen-flags.ts — part of live-station's PersistSnapshot
export const KeenFlagsSchema = z.object({ fired: z.boolean(), closed: z.boolean() }).strict();
// keen/sequence.ts (pure)
export type KeenStep =
  | { kind: "pause" } | { kind: "resume" } | { kind: "vibrate"; ms: 400 }
  | { kind: "cue"; spec: SoundSpec } | { kind: "line"; item: SpeakItem };
export function planKeenSequence(input: Readonly<{ sound: SoundSetting; hasFamilyVoice: boolean;
  hasSecretWord: boolean; lang: Lang; manifest: VoiceManifest; voices: readonly VoiceLike[];
  canVibrate: boolean }>): readonly KeenStep[];
```
`stationStep` handles the engine `keen` event: if `keen.fired` is false it sets `fired`, opens the
card and emits `start_keen` with the plan; otherwise it does nothing. A restored snapshot with
`fired && !closed` opens the card and emits no sound. A `hangup_request` while the card is open
swaps the headline key and queues the spoken title behind the current step.

```ts
// seance/seance-keen.ts (pure)
export type SeanceKeenState = Readonly<{ sessionId: string; fired: boolean; open: boolean;
  soundPending: boolean; hangup: "idle" | "sent" | "seen" }>;
export function seanceKeenStep(s: SeanceKeenState, e: SeanceKeenEvent): Readonly<{
  state: SeanceKeenState; play: SoundSpec | null; send: "hangup_request" | null }>;
// events: verdict { keen }, alert { stage }, audio_unlocked, hangup_pressed, ack, closed
```
The first trigger sets `fired` and `open` and returns `play` when audio is unlocked, else
`soundPending`. `audio_unlocked` with `soundPending && open` returns `play` once.

```ts
// private/store.ts — IndexedDB "keen-station", version 1, one object store "private"
export interface PrivateStore {
  getVoice(id: "family.keen"): Promise<Blob | null>; putVoice(id: "family.keen", clip: Blob): Promise<void>;
  deleteVoice(id: "family.keen"): Promise<void>;
  getSecret(): Promise<Readonly<{ has: boolean; word: string | null }>>;
  putSecret(value: Readonly<{ has: boolean; word: string | null }>): Promise<void>;
}
export function openPrivateStore(idb: IDBFactory): Promise<PrivateStore>;
export function createMemoryPrivateStore(): PrivateStore;   // tests
// private/recorder.ts
export const MAX_CLIP_MS = 15_000;
export function pickMimeType(isTypeSupported: (t: string) => boolean): string | null;
// audio/webm;codecs=opus, then audio/mp4, then audio/ogg;codecs=opus
export function createRecorder(deps: RecorderDeps): Recorder;   // start, stop → Blob; stops tracks
// private/mask.ts (pure)
export function maskSecretWord(text: string, word: string | null): string;
```
`maskSecretWord` NFC-normalises both sides, escapes the word for a regular expression, and
replaces matches bounded by non-letter, non-mark, non-digit characters (`\p{L}\p{M}\p{N}`), case
insensitive, with `[WORD]`. `[WORD]` contains no PII pattern, so redaction leaves it alone.

## Data Models

Station strings (`apps/web/src/locales`): `keen.card.headline`, `keen.card.rite.secret`,
`keen.card.rite.callback`, `keen.card.ward`, `keen.card.action` ("Hold to close"),
`keen.card.hold_hint`, `keen.voice.fallback`, `setup.record.*`, `setup.secret.*`,
`settings.sound.*`, `seance.hangup.{sent,seen}`, `seance.sound.locked`, `keen.guardian.headline`,
`keen.guardian.folklore`. Operator line IDs in `public/voice/manifest.json`:
`keen.card.rite.secret`, `keen.card.rite.callback`, `keen.card.ward`, `keen.voice.fallback`,
`hangup.prompt.title`. The shared key `taar.telegram.keen` lives in `packages/engine/locales`.

IndexedDB records: `voice/family.keen` → `{ blob, mime, durationMs }`; `secret` →
`{ has, word }`. Nothing about the keen is written to `localStorage` except the Sound setting
inside `keen.settings`, and nothing to `sessionStorage` except `KeenFlags`.

## Correctness Properties

### Property P33: the keen fires at most once per session
*For any* session history of engine events (repeated `keen`), verdicts, reconnects, hang-up
requests, card closes and reload points restoring a snapshot, the station emits `start_keen` at
most once, and exactly once if a `keen` event occurred before the session ended; *for any* séance
history of verdicts, stage-5 alerts and audio unlocks, `seanceKeenStep` returns `play` at most once.
**Validates: Requirements 1.1, 1.2, 1.3, 7.5**

### Property P34: the card closes only after a 2-second hold
*For any* sequence of `down`, `up`, `cancel` and `tick` events with non-decreasing times, `done` is
true exactly when some press lasted at least 2,000 ms from its `down` to an observed `tick` or `up`
with no `up` or `cancel` in between; no other event closes the card.
**Validates: Requirements 3.1, 3.2, 3.4, 7.3**

### Property P35: every sound stays within its limits
*For any* Sound setting, `checkSound` returns no problems for `keenSpec` under
`GUARDIAN_KEEN_LIMITS` and for `lowCueSpec` and `intrusionToneSpec` under `STATION_CUE_LIMITS`;
and *for any* generated spec that `checkSound` accepts, its peak is within the limit, every attack
is ≥ 10 ms, the first keen attack is ≥ 0.8 s and no keen phrase rises in pitch.
**Validates: Requirements 8.1, 8.2, 8.3, 8.4**

### Property P36: recordings and the secret word never leave the station
*For any* secret word (Latin, Devanagari, Tamil, with punctuation) and any stream of finals that
contain it in any case and position, `maskSecretWord` output contains no whole-word occurrence of
it; and *for any* setup-and-call history run through the station orchestrator with spies on
`fetch`, `WebSocket.send`, `console`, `localStorage` and `sessionStorage`, no captured value
contains the word or bytes of the recorded clip.
**Validates: Requirements 5.3, 6.2, 6.3, 4.4**

P33 to P36 are new catalogue entries (task 1.1).

## Error Handling

| Case | Behaviour |
|---|---|
| `MediaRecorder` or `getUserMedia` missing / denied | Record step says so; setup continues |
| IndexedDB unavailable (private mode) or quota error | Store falls back to "no voice, no word"; step says recordings cannot be kept |
| `navigator.storage.persist()` false | Settings note that the browser may clear recordings |
| Clip fails to decode at keen time | Sequence uses `keen.voice.fallback` |
| `speechSynthesis` silent | 20 s fallback (live-station `playLine`); card text stays |
| Séance audio locked | `seance.sound.locked`; play once on the next tap while open |
| Spec fails `checkSound` | Throws in development and tests; production plays nothing for that cue |

## Testing Strategy

- **Unit:** `peakDbfs` on known gains; `checkSound` on each violation; `normaliseGain`; `pickMimeType`;
  `planKeenSequence` for every combination of sound, voice, secret word and vibration;
  `maskSecretWord` examples (Hindi word inside a Hinglish line, word as a substring of another word
  stays); private store against `createMemoryPrivateStore`.
- **Property (fast-check, ≥ 100 runs):** P33 on `stationStep` and `seanceKeenStep`; P34 on
  `holdStep` with generated event streams around the 2,000 ms boundary; P35 on the three specs and
  on generated specs; P36 on `maskSecretWord` with script-mixed generators and on the orchestrator
  with injected fakes.
- **Component:** `KeenCard` role, labels, focus on open, Escape and outside taps ignored, hold
  progress text; séance Hang up now states.
- **E2E (Playwright + axe):** `tests/e2e/keen.spec.ts`: Replay to stage 5 shows the card on station
  and demo séance, axe clean with 7:1 contrast check on the card, a 1.9 s hold leaves it open, a
  2.1 s hold closes it, reload does not reopen it; real IndexedDB stores and reads a fake clip.
- **Listening check (owner):** levels and timbre on the F15 and a laptop; record in docs/KIRO_LOG.md.

## Decisions to record (numbers assigned when added to docs/DECISIONS.md)

1. **Secret word in station IndexedDB only.** Rejected: D1 or room storage; guardian devices; no
   storage (cannot mask). See requirements analysis note 1.
2. **Recordings never uploaded; recorded on the station.** Rejected: recording on the guardian's
   phone and syncing (an upload of a voice that could be misused).
3. **Sounds as checked data.** Rejected: hand-written Web Audio graphs per sound (limits untestable).
4. **One shared card, two action modes.** Rejected: separate station and séance cards (drift).
5. **No-rise pitch rule as the siren test.** Rejected: "no sirens" as a review-only rule.
