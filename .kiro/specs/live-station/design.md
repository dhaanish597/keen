# Design: Live station

## Overview

The station is three layers. **Adapters** talk to the browser (speech recognition, speech
synthesis, Web Audio, wake lock, storage, fetch, WebSocket). **Pure cores** decide: the pipeline
(mask, hold-back, window), the analyze scheduler and `stationStep`, a reducer that turns events
into station state and effects. **Screens** render state and call adapters through effects. All
the rules that the properties check live in the pure cores, so they are tested without a browser.

Names used and not redefined: `redact`, `redactWindow`, `step`, `initialState`, `VerdictSchema`,
`AnalyzeResponseSchema`, `EngineEvent` (engine); `SwitchboardClient`, `chooseCutInLine`,
`waitForNotified`, station store (guardian-switchboard); `maskSecretWord`, `KeenCard`,
`holdStep`, `playCue` (the-keen).

## Architecture

```
SpeechRecognition ─▶ speech/recognizer ─▶ final ─▶ pipeline/mask ─▶ engine.step (local, immediate)
                     (restart, dedupe,            │                        │ verdict, events
                      echo guard)                 ▼                        ▼
                                          pipeline/holdback ─▶ released ─▶ core/station-step ─▶ effects
                                                                 │            ▲      speak / tone / send / ack
                                          analyze/scheduler ─────┘            │
                                          (1.2 s, ≤ 40, 1 in flight) ─▶ POST /api/analyze ─▶ step(candidates)
                                          switchboard client ◀──▶ room (presence, notified, hangup_request)
```

| File | Role |
|---|---|
| `apps/web/src/station/speech/{recognizer,dedupe,echo,speak,voices}.ts` | Ported from `spike/` with tests |
| `apps/web/src/station/pipeline/{holdback,window,ends-in-digit}.ts` | Pure hold-back and window |
| `apps/web/src/station/analyze/{client,scheduler}.ts` | Analyze request and pure scheduler |
| `apps/web/src/station/core/{station-state,station-step,persist}.ts` | Pure reducer and its sessionStorage snapshot |
| `apps/web/src/station/audio/intrusion-tone.ts` | Intrusion tone schedule; uses the-keen's shared `apps/web/src/audio/{context,envelope,sounds}.ts` |
| `apps/web/src/station/lines.ts` | Operator line, `speechSynthesis` or text, with pause and resume |
| `apps/web/src/station/wake-lock.ts` | Request and re-acquire |
| `apps/web/src/station/useStation.ts` | Wires adapters, cores and the switchboard client |
| `apps/web/src/station/ui/{StationScreen,Meter,RiteCard,DegradedBadge,HangupPrompt,HelpFooter}.tsx` | Screens |
| `apps/web/src/setup/{SetupFlow,ConsentScreen,LanguageStep,ForWhomStep,NicknameStep,PairStep}.tsx` | Setup |
| `apps/web/src/settings/settings-store.ts` | `keen.settings` in `localStorage` (zod) |
| `apps/web/src/i18n/{t,I18nProvider}.ts(x)` | `t(key, params)` over both locale sets |
| `apps/web/src/locales/{en,hi,ta}.json`, `apps/web/src/locales/pending.json` | Station strings, pending list |
| `apps/web/public/voice/manifest.json`, `voice/<lang>/<key>.webm` | Operator lines |
| `scripts/check-locales.mjs` | P21 and the pending check, run in CI |

`App.tsx` gains a minimal path switch for `/`, `/setup`, `/pair` and `/seance/*`. The spike page
stays at `/spike` until the station passes its device check, then is deleted in one commit.

## Components and Interfaces

```ts
// speech/recognizer.ts — same contract as spike/recognizer.ts; constants move to station/config.ts
export function createRecognizer(deps: RecognizerDeps): Recognizer;   // start, stop, pause, resume
// speech/echo.ts — the spike's classifyEcho plus the drop rule of Requirement 4.5
export function shouldDropFinal(verdict: EchoVerdict): boolean;      // duringSpeech || overlapFlag

// pipeline/ends-in-digit.ts — delegates to the engine helper once exported (open question 1)
export function endsInDigitUnit(text: string): boolean;

// pipeline/holdback.ts (pure; time passed in)
export type Raw = Readonly<{ id: string; t: number; text: string }>;      // masked, unredacted
export type HoldState = Readonly<{ held: Raw | null }>;
export type HoldOut = Readonly<{ state: HoldState; release: readonly Raw[]; redacted: readonly string[];
  timerAt: number | null }>;
export const HOLD_MS = 2_000;
export function holdOnFinal(s: HoldState, u: Raw): HoldOut;    // held + u → redactWindow([held, u])
export function holdOnTimer(s: HoldState, now: number): HoldOut; // held alone → [redact(held)]

// pipeline/window.ts
export const WINDOW_SIZE = 6;
export function pushReleased(w: readonly Utterance[], items: readonly Utterance[]): readonly Utterance[];
```

`holdOnFinal` with nothing held releases `u` at once unless `endsInDigitUnit(u.text)`, in which
case it holds `u`. With something held, it releases both, redacted together, and holds neither,
even if `u` also ends in a digit. That bounds the delay at one utterance or 2 s and keeps a number
split across two finals inside one `redactWindow` call.

```ts
// analyze/scheduler.ts (pure)
export type SchedState = Readonly<{ due: number | null; inFlight: boolean; sent: number;
  pausedUntil: number | null; stopped: boolean }>;
export const ANALYZE_DEBOUNCE_MS = 1_200; export const MAX_ANALYZE = 40;
export function onRelease(s: SchedState, now: number): SchedState;
export function onTick(s: SchedState, now: number): Readonly<{ state: SchedState; send: boolean }>;
export function onResult(s: SchedState, r: "ok" | "degraded" | "rate_limited" | "unauthorized" | "failed",
  now: number): SchedState;
// analyze/client.ts
export function analyze(deps: Readonly<{ fetch: typeof fetch; token: string }>,
  body: AnalyzeRequest): Promise<AnalyzeResult>;    // parses with AnalyzeResponseSchema, 8 s timeout
```

```ts
// core/station-state.ts
export type StationState = Readonly<{
  sessionId: string | null; displayedStage: Stage; risk: number;
  cutIn: Readonly<{ status: "idle" | "waiting" | "spoken" | "shown"; line: CutInKey | null; waitUntil: number | null }>;
  notified: boolean; reachable: number; degraded: boolean;
  speaking: null | Readonly<{ kind: "cut_in" | "hangup" | "keen" | "tone"; key: string }>;
  queue: readonly SpeakItem[]; hangupPrompt: boolean; keen: KeenFlags;   // KeenFlags from the-keen
  joinedToneLeft: number; offlineSpeech: boolean;
}>;
// core/station-step.ts
export type StationEvent =
  | { kind: "session"; sessionId: string; guardians: number; restored: PersistSnapshot | null }
  | { kind: "verdict"; verdict: Verdict; events: readonly EngineEvent[] }
  | { kind: "notified" } | { kind: "presence"; reachable: number; joined: boolean }
  | { kind: "hangup_request"; id: string } | { kind: "hangup_dismissed" }
  | { kind: "speech_done" } | { kind: "tick" } | { kind: "analyze"; degraded: boolean }
  | { kind: "speech_network"; down: boolean } | { kind: "end" };
export type StationEffect =
  | { kind: "speak"; item: SpeakItem } | { kind: "pause_recognition" } | { kind: "resume_recognition" }
  | { kind: "send_ack"; ref: string } | { kind: "persist"; snapshot: PersistSnapshot }
  | { kind: "announce"; key: string };
export function stationStep(s: StationState, e: StationEvent, now: number):
  Readonly<{ state: StationState; effects: readonly StationEffect[] }>;
```

Rules inside `stationStep`:
- `displayedStage = max(displayedStage, verdict.stage)`; a restored snapshot seeds it (P29).
- `cut_in` event with `cutIn.status = idle`: if `reachable > 0` and not notified, go to `waiting`
  with `waitUntil = now + 3000`; otherwise speak at once. A `tick` past `waitUntil` or `notified`
  while waiting speaks. The line is `chooseCutInLine(notified)` read at the moment the `speak`
  effect is emitted (P31). Any later `cut_in` is ignored (P30). A restored snapshot with
  `cutIn.status ≠ idle` never speaks again.
- `notified` after `spoken` sets status `shown` and announces `station.family.alerted`.
- Speech is a queue: one item speaks at a time; each `speak` is preceded by `pause_recognition`
  and the last `speech_done` is followed by `resume_recognition`. The intrusion tone joins the
  same queue, so "one thing moves at a time" holds for sound too.
- `hangup_request` emits `send_ack` always, and shows the prompt and queues its spoken title only
  when no prompt is open. While the keen card is open, the-keen's rules apply instead.
- Every state change that touches `displayedStage`, `cutIn.status` or `keen` emits `persist`.

```ts
// core/persist.ts — sessionStorage "keen.station.session"; numbers, booleans and ids only
export const PersistSnapshotSchema = z.object({ sessionId: SessionIdSchema, displayedStage: StageSchema,
  cutIn: z.enum(["idle", "waiting", "spoken", "shown"]), keen: KeenFlagsSchema }).strict();
```

```ts
// lines.ts — plays a line and reports done exactly once
export type SpeakItem = Readonly<{ key: string; source: "operator" | "family" | "tts" | "text"; lang: Lang }>;
export function resolveLine(key: string, lang: Lang, assets: VoiceManifest, voices: readonly VoiceLike[]): SpeakItem;
export function playLine(item: SpeakItem, deps: LineDeps): Promise<"done" | "failed">;
```
Operator lines play through the shared `AudioContext` master gain and compressor. `speechSynthesis`
uses the spike's `speakOnce` with its 20 s fallback. A text-only line resolves at once and the UI
shows it.

## Data Models

```ts
// settings/settings-store.ts — localStorage "keen.settings"
export const SettingsSchema = z.object({
  consent: z.object({ version: z.int(), at: z.string() }).nullable(),
  lang: LangSchema, forParent: z.boolean(), calm: z.boolean(),
  sound: z.enum(["calm", "full", "off"]),
}).strict();
// station/config.ts
export const LIVE_SPEECH_LANGS = { en: "en-IN", hi: "hi-IN", ta: null } as const;  // ta set after device check
// public/voice/manifest.json
export const VoiceManifestSchema = z.record(LangSchema, z.array(z.string().regex(/^[a-z_.]+$/)));
```

Locale files are flat JSON objects from key to string. `pending.json` lists `<lang>.<key>`
entries awaiting owner review. Station keys: `consent.*`, `setup.*`, `station.*`, `rite.1`…
`rite.4`, `hangup.prompt.*`, `help.*`, `settings.*`. Shared keys in `packages/engine/locales`:
`stage.<n>.plain`, `cutin.alerted`, `cutin.listening`, `taar.*`.

English drafts: `rite.1` "I will call back on the official number." `rite.2` "I will check this
with my family first." `rite.3` "I don't keep secrets from my family." `rite.4` "I will not decide
anything on this call." `cutin.listening` "This is Keen, the operator. I am listening to this
call." `cutin.alerted` "This is Keen, the operator. Your family has been alerted."

## Correctness Properties

### Property P21: locale files have identical key sets
*For any* key in any of `apps/web/src/locales/{en,hi,ta}.json` (and separately
`packages/engine/locales/{en,hi,ta}.json`), the key exists in the other two files of its set with
the same placeholder names.
**Validates: Requirements 10.1**

### Property P29: the meter never goes down within a session
*For any* sequence of verdicts (any stages, in any order, including late analyze results), with
any reload points restoring a `PersistSnapshot`, the sequence of displayed stages is
non-decreasing and every displayed stage equals the maximum verdict stage seen so far.
**Validates: Requirements 7.1, 7.2**

### Property P30: the cut-in is spoken at most once per session
*For any* session history of verdicts, repeated `cut_in` events, notifications, presence changes,
ticks, speech completions and reloads, at most one `speak` effect with a `cutin.*` key is emitted,
and exactly one if a `cut_in` event occurred and the session did not end first.
**Validates: Requirements 8.1, 8.2**

### Property P31: "family alerted" is never spoken before a guardian was notified
*For any* session history, every `speak` effect with key `cutin.alerted` is preceded by a
`notified` event in the same session.
**Validates: Requirements 8.2**

### Property P32: no number leaves the station
*For any* stream of finals and timer ticks, including digit runs (ASCII, Devanagari, Tamil, spoken)
split across consecutive finals at any point, no released text, and no concatenation of two
consecutively released texts, contains a run of 6 or more digits.
**Validates: Requirements 5.2, 5.3**

P29 to P32 are new catalogue entries (task 1.1).

## Error Handling

| Case | Behaviour |
|---|---|
| Speech recognition missing (not Chrome/Edge) | Start disabled; `station.speech.unsupported` with the browsers that work |
| Microphone denied | `station.mic.denied` with steps; no retry |
| Wake lock refused | `station.wakelock.failed` ("Keep the screen on"); listening continues |
| `POST /api/sessions` fails | Local-only, badge on, family shown as unreachable; retry on next Start |
| Analyze 429 / 401 / timeout | Scheduler pauses 60 s / stops / continues; badge on |
| Socket closed | Backoff reconnect; never claims family alerted until a new `guardian_notified` |
| `speechSynthesis` never ends | 20 s fallback resolves the line, recognition resumes |
| Storage parse fails | Stored value ignored and replaced; consent asked again |

Nothing logs text. The station's own debug log, if any, masks digits as the spike's `maskDigits`.

## Testing Strategy

- **Unit (Vitest + jsdom):** ported recogniser tests with a fake `SpeechRecognition`;
  `shouldDropFinal`; scheduler; `resolveLine`; settings and persist schemas.
- **Property (fast-check, ≥ 100 runs):** P29, P30 and P31 on `stationStep` with generated event
  histories and times; P32 on the hold-back with the redaction arbitraries (shared from the engine
  tests once exported, else copied generators that reach Devanagari, Tamil and spoken digits);
  P21 in `scripts/check-locales.mjs` tests.
- **Component (Testing Library):** consent gate, setup steps, meter text and live region, stage-4
  hiding, hang-up prompt hold, help footer on every screen.
- **E2E (Playwright + axe):** `tests/e2e/station.spec.ts` with a fake recogniser injected through
  `window.__keenTestRecognizer` (test builds only): Replay-style finals drive stage 0 → 4, cut-in
  text appears, demo guardian joins, `guardian_notified` arrives, axe clean at stages 0, 3, 4.
- **Device check (owner):** Chrome on the Samsung F15 beside a phone on speaker, en and hi, and ta
  if it works; record restart counts, echo drops and cut-in audibility in docs/KIRO_LOG.md, and set
  `LIVE_SPEECH_LANGS.ta` only if Tamil passes.

## Decisions to record (numbers assigned when added to docs/DECISIONS.md)

1. **Pure `stationStep` reducer.** Rejected: rules spread across React hooks (untestable P30/P31).
2. **Local `step` runs before the hold-back.** Rejected: holding back from the engine too (2 s
   meter lag on any number).
3. **Stage and fired flags in `sessionStorage`.** Rejected: no persistence (reload repeats the
   cut-in, drops the meter); storing engine state (holds evidence, which is transcript text).
4. **Drop, not flag, self-echo finals.** Rejected: dropping all finals within 1.5 s (loses caller lines).
5. **Operator lines as static assets with a manifest.** Rejected: always `speechSynthesis` (Hindi
   and Tamil voices missing on some Android phones).
6. **One language choice.** Rejected for now: separate screen and listening languages (setup step).
