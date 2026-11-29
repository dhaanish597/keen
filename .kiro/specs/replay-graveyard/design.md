# Design: Replay and Graveyard

## Overview

Replay adds one thing to the station: a **scripted source** that has the recogniser's interface
and is driven by a pure **timeline** reducer. Everything after the source is the live station
(`useStation`), so Replay exercises the real hold-back, redaction, `step`, analyze scheduler,
switchboard room, cut-in, taar and keen. Two small hooks are needed from live-station: an
injectable recogniser factory and an `onTrace` callback, which feeds the "what the engine saw"
panel from the same objects the station used.

The Graveyard stores **keys, not words**. When a call ends the station reduces engine state to a
`CallSummary` (enums, stage numbers, explanation keys); a tombstone is that summary plus language,
day and source. The Worker accepts only a strict schema with no free-text field, so a tombstone
cannot carry caller text even if a client tried. The public page renders the keys in the viewer's
language. Rehearsal-lite is optional and runs offline from train scripts.

Names used and not redefined: `step`, `redact`, `redactWindow`, `tokenize`, `normalizeToken`,
`EXPLANATION_KEYS`, `SIGNAL_TYPES`, `StageSchema`, `LangSchema`, `ENGINE_CONFIG` (engine);
`useStation`, `Recognizer`, `createScheduler` limits, `playLine`, `t`, settings store,
`StationScreen` (live-station); `SessionCreateResponseSchema`, `verifyToken`, `constantTimeEqual`
(`apps/worker/src/signing/`, D27), `CounterStore`, `clientKey`, `LIMITS`, cron cleanup
(guardian-switchboard, ai-signal-layer); `KeenCard` (the-keen); `uqr` (live-station 5.3).

## Architecture

```
packages/corpus/demo/demo.jsonl ─ validate-demo (CI) ─▶ apps/web/src/replay/scripts.ts (review: done only)
/replay ─ ScriptPicker ─▶ POST /api/sessions {mode: demo} ─▶ stationToken, demoGuardianUrl ─▶ FamilyViewOffer (tab, copy, QR)
        ─ ReplayControls ─▶ timeline (pure) ◀── block/unblock ── station speech queue, prompt, keen card
                               │ emit turn i
                               ▼
              scripted-source ─ caller-voice (speechSynthesis) ─▶ onFinal ─▶ useStation (live-station)
                                                         holdback · redact · step · analyze(≤ 8) · room
                                                         │ onTrace
                                                         ▼
                                                    EnginePanel
call end (live or Replay, stage ≥ 3) ─▶ buildCallSummary ─▶ BuryOffer ─▶ POST /api/graveyard ─▶ D1 tombstones (pending)
owner ─ scripts/graveyard.mjs ─▶ GET pending / POST approve|reject (Bearer GRAVEYARD_ADMIN_TOKEN)
/graveyard ─▶ GET /api/graveyard (approved, cached 300 s) ─▶ Tombstone cards
/rehearsal (optional) ─ ghosts.json (train, review done) ─▶ choices ─▶ rehearsalScore
```

| File | Role |
|---|---|
| `packages/corpus/demo/demo.jsonl`, `packages/corpus/SCHEMA.md` (Demo section) | Demo scripts, CC BY 4.0 |
| `packages/engine/src/demo/demo-script.ts` | `DemoScriptSchema`, `estimateRunS` |
| `scripts/validate-demo.mjs`, `scripts/lib/demo-validate.mjs` | Demo checks (CI) |
| `apps/web/src/replay/{scripts,timeline,scripted-source,caller-voice,trace}.ts` | Script loading, pure timeline, source, voice, trace types |
| `apps/web/src/replay/ui/{ReplayPage,ScriptPicker,FamilyViewOffer,ReplayControls,ReplayLabel,EnginePanel}.tsx` | Screens |
| `packages/engine/src/graveyard/{schema,summary,family-guess}.ts` | Tombstone schemas, `buildCallSummary`, `guessFamily` |
| `packages/engine/lexicon/families.json` | Family cue phrases from train, with `minHits` |
| `apps/web/src/graveyard/{client,useBury}.ts`, `ui/{BuryOffer,Tombstone,GraveyardPage}.tsx` | Station offer, card, public page |
| `apps/worker/src/graveyard/{repo,admin-auth,day}.ts`, `apps/worker/src/routes/graveyard.ts` | D1 repo, admin check, India day |
| `apps/worker/migrations/0004_tombstones.sql` | D1 schema |
| `scripts/graveyard.mjs`, `scripts/lib/graveyard-cli.mjs`, `scripts/lib/keychain.mjs` | Owner CLI; `SECRET_NAMES` gains the token |
| Optional: `apps/web/src/rehearsal/{ghosts.json,ghosts.ts,score.ts,rehearsal-weights.json,RehearsalPage.tsx}`, `scripts/build-ghosts.mjs` | Rehearsal-lite |

## Components and Interfaces

```ts
// packages/engine/src/demo/demo-script.ts — mirrors SCHEMA.md; the validator also runs ScriptSchema
export const DemoScriptSchema = z.object({
  id: z.string().regex(/^demo-(?:[a-z_]+|benign-[a-z_]+)-(?:en|hi|ta)-\d{2}$/),
  family: z.enum([...FAMILIES, "benign"]), lang: LangSchema, script: z.enum(["latin", "native", "mixed"]),
  label: z.enum(["scam", "benign"]), turns: z.array(TurnSchema).min(6).max(24),
  stage_marks: z.array(StageMarkSchema), money_turn: z.int().nullable(), benign_kind: z.string().optional(),
  review: z.enum(["pending", "done"]), notes: z.string().optional(),
  demo: z.object({ titleKey: z.string().regex(/^replay\.script\.[a-z_]+$/),
    expected: z.object({ maxStage: z.int().min(0).max(5), cutIn: z.boolean(), keen: z.boolean() }).strict() }).strict(),
}).strict();
export const WORDS_PER_S = 2.5; export const TURN_GAP_MS = 300;
export function estimateRunS(script: DemoScript, speed: 1 | 2): number;
// Σ over turns of max(gap_i / speed, previous speech + 0.3 s), speech = words / (2.5 × rate(speed))
```
`validate-demo` checks per line: both schemas; at most 10 caller turns; `estimateRunS(s, 2) ≤ 75`;
no id or turn text shared with `data/all/` (which holds every script of every split, compared by
sha256 of normalised text; failures print ids and line numbers, never text); no lexicon `sources`
or prompt example cites a `demo-` id; and a lexicon-only replay (`step` with no candidates, one turn
at a time, `now` from `t`) reaches `expected.maxStage` and fires `cut_in` and `keen` as expected.
It never opens the heldout folder.

```ts
// apps/web/src/replay/timeline.ts (pure; times are play-clock ms, pauses excluded)
export type TimelineState = Readonly<{
  turns: readonly Readonly<{ t: number }>[]; next: number; playing: boolean; speed: 1 | 2;
  clock: number; lastWall: number | null; blocked: boolean; speaking: boolean;
  prevStart: number | null; prevEnd: number | null; ended: boolean }>;
export type TimelineEvent =
  | { kind: "play" | "pause" | "end"; wall: number } | { kind: "speed"; speed: 1 | 2 }
  | { kind: "block"; on: boolean; wall: number } | { kind: "turn_done"; wall: number }
  | { kind: "tick"; wall: number };
export function timelineStep(s: TimelineState, e: TimelineEvent):
  Readonly<{ state: TimelineState; emit: number | null }>;
export function dueAt(s: TimelineState): number | null;
// turn 0: clock 0; turn i: max(prevStart + (t_i − t_{i−1}) × 1000 / speed, prevEnd + 300)
```
The clock advances while `playing && !blocked`, including while a turn is speaking, so the next
gap can overlap the caller's speech. A turn is emitted only when `playing && !blocked && !speaking
&& clock ≥ dueAt`.

```ts
// apps/web/src/replay/scripted-source.ts — satisfies live-station's Recognizer
export type ScriptedSource = Recognizer & Readonly<{
  play(): void; pausePlayback(): void; setSpeed(s: 1 | 2): void; end(): void;
  block(on: boolean): void; onTurn(cb: (turn: ShownTurn) => void): () => void }>;
export function createScriptedSource(deps: Readonly<{ script: DemoScript; onFinal: (f: Final) => void;
  voice: CallerVoice; now: () => number; every: (ms: number, fn: () => void) => () => void;
  sound: SoundSetting }>): ScriptedSource;
```
`pause()`/`resume()` from the recogniser interface (called by the station's speech queue) map to
`block(true/false)`. `useReplay` also blocks while `StationState.hangupPrompt` or the keen card is
open. On emit, the source shows the turn, speaks a caller turn through `voice.speak` (rate 1.0 or
1.5; text-only for user turns, Sound Off or no voice, for `0.4 s × words / speed`), then calls
`onFinal({ id: "r" + i, t: clock / 1000, text })` and `turn_done`. Finals bypass dedupe and the
echo guard, which exist for microphones, and enter the pipeline at the secret-word mask (with no
word) like any final.

```ts
// apps/web/src/replay/trace.ts — emitted by useStation's onTrace (live-station hook)
export type EngineTrace =
  | Readonly<{ kind: "step"; at: number; ids: readonly string[]; source: "local" | "candidates";
      accepted: readonly Signal[]; verdict: Verdict }>
  | Readonly<{ kind: "analyze"; at: number; ids: readonly string[];
      result: "ok" | "degraded" | "rate_limited" | "unauthorized" | "failed";
      provider: Provider | null; model: string | null; latencyMs: number | null; degraded: boolean | null }>;
export const REPLAY_STATION_LIMITS = { maxAnalyze: 8 } as const;   // passed to the scheduler
```
The panel keeps the last 60 traces in memory and renders them as text; it shows evidence because
the text is the synthetic script. A live station never mounts the panel.

```ts
// packages/engine/src/graveyard/summary.ts (pure)
export type CallSummary = Readonly<{ maxStage: Stage; trail: readonly Stage[];
  explanation: readonly ExplanationKey[]; family: FamilyGuess }>;
export function stageTrail(history: readonly (readonly SignalType[])[]): readonly Stage[];
// stage of each type (engine-rules table), in order of first appearance, each once; LEGIT_MARKER ignored
export function buildCallSummary(input: Readonly<{ verdicts: readonly RoomVerdict[];
  redactedTexts: readonly string[] }>, families: FamilyLexicon): CallSummary;
// maxStage = last verdict stage; explanation = last verdict's keys; family = guessFamily(redactedTexts)
// packages/engine/src/graveyard/family-guess.ts (pure)
export type FamilyGuess = (typeof FAMILIES)[number] | "unknown";
export function guessFamily(texts: readonly string[], lex: FamilyLexicon): FamilyGuess;
// tokenises with the engine's tokenize/normalizeToken; counts distinct phrase hits per family;
// the top family wins when hits ≥ lex.minHits and it beats the runner-up; else "unknown"
```
The station calls `buildCallSummary` on Stop listening (live-station 3.5) or at the end of a Replay
run, before memory is cleared, through a `beforeClear` hook on `useStation`, and keeps only the
`CallSummary` in React state with a 10-minute timer.

```ts
// apps/worker/src/routes/graveyard.ts
// POST /api/graveyard            Bearer station token (verifyToken, role station)  → 201 { ok, id }
// GET  /api/graveyard?cursor=    public, approved only, 20 per page, Cache-Control: public, max-age=300
// GET  /api/graveyard/pending    admin
// POST /api/graveyard/:id/approve, /api/graveyard/:id/reject   admin
// apps/worker/src/graveyard/admin-auth.ts
export function checkAdmin(header: string | undefined, secret: string | undefined):
  Promise<"ok" | "unauthorized" | "unconfigured">;   // constantTimeEqual on the bearer value
// apps/worker/src/graveyard/day.ts
export function indiaDay(nowMs: number): string;       // YYYY-MM-DD at UTC+05:30
export function dayWithinOne(day: string, nowMs: number): boolean;
// apps/worker/src/graveyard/repo.ts
export interface TombstoneRepo {
  insert(row: TombstoneRow): Promise<void>; listApproved(cursor: Cursor | null, limit: 20): Promise<Page>;
  listPending(limit: 50): Promise<readonly TombstoneRow[]>;
  approve(id: string, day: string): Promise<boolean>; reject(id: string): Promise<boolean>;
  deletePendingBefore(day: string): Promise<number>;
}
```
Limits: `LIMITS.graveyardPerSession` (1, whole session; key `HMAC(LINK_HMAC_KEY, "grave:" +
sessionId)`, so D1 never holds the session ID), `LIMITS.graveyardPerIpDay` (5),
`LIMITS.graveyardAdminPerIpHour` (60, consumed before `checkAdmin`). Every row read from D1 is
parsed with `TombstoneSchema`; a row that fails is skipped and logged as `tombstone_bad_row` with
its id only.

```ts
// apps/web/src/rehearsal/score.ts (optional; pure)
export type Behaviour = Readonly<{ kind: "rite" | "hang_up" | "risky"; stage: Stage }>;
export type RehearsalWeights = Readonly<{ rite: number; hang_up: number; risky: number }>;  // rehearsal-weights.json
export function rehearsalScore(bs: readonly Behaviour[], w: RehearsalWeights): number;
// S = Σ safe weights, R = Σ risky weights; S + R = 0 → 0; else round(100 × S / (S + R))
```

## Data Models

```ts
// packages/engine/src/graveyard/schema.ts
export const FAMILIES = ["digital_arrest", "courier_customs", "bank_kyc", "investment_group",
  "electricity", "relative_emergency", "tech_support", "job_task"] as const;
export const TombstoneSubmitSchema = z.object({
  family: z.enum([...FAMILIES, "unknown"]), maxStage: z.union([z.literal(3), z.literal(4), z.literal(5)]),
  trail: z.array(StageSchema.min(1)).min(1).max(5),          // refined: distinct, max(trail) = maxStage
  explanation: z.array(z.enum(EXPLANATION_KEYS)).min(1).max(3), // refined: distinct
  lang: LangSchema, day: z.iso.date(), source: z.enum(["live", "replay"]),
}).strict();
export const TombstoneSchema = TombstoneSubmitSchema.extend({ id: z.string().regex(/^[A-Za-z0-9_-]{12}$/),
  status: z.enum(["pending", "approved"]), approvedDay: z.iso.date().nullable() }).strict();
export const GraveyardPageSchema = z.object({ ok: z.literal(true),
  tombstones: z.array(TombstoneSchema).max(20), nextCursor: z.string().max(64).nullable() }).strict();
// packages/engine/lexicon/families.json
// { "version": 1, "minHits": 2, "sources": ["<train ids>"], "families": { "<family>": { "en": [...], "hi": [...], "ta": [...] } } }
```

```sql
-- apps/worker/migrations/0004_tombstones.sql
CREATE TABLE tombstones (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('pending','approved')),
  family TEXT NOT NULL CHECK (family IN ('digital_arrest','courier_customs','bank_kyc',
    'investment_group','electricity','relative_emergency','tech_support','job_task','unknown')),
  max_stage INTEGER NOT NULL CHECK (max_stage BETWEEN 3 AND 5),
  trail TEXT NOT NULL CHECK (length(trail) BETWEEN 1 AND 9),        -- "1,2,4,3,5"
  explanation TEXT NOT NULL CHECK (length(explanation) <= 160),     -- JSON array of keys
  lang TEXT NOT NULL CHECK (lang IN ('en','hi','ta')),
  day TEXT NOT NULL CHECK (length(day) = 10),                       -- call day, India time
  source TEXT NOT NULL CHECK (source IN ('live','replay')),
  approved_day TEXT CHECK (approved_day IS NULL OR length(approved_day) = 10),
  CHECK ((status = 'approved') = (approved_day IS NOT NULL))
) WITHOUT ROWID;
CREATE INDEX tombstones_public ON tombstones (status, approved_day DESC, id DESC);
CREATE INDEX tombstones_pending_day ON tombstones (status, day);
```

Locale keys (web set): `replay.label`, `replay.label.detail`, `replay.script.<name>`,
`replay.{pick,family_view,copy_link,qr,play_without,local_only,model_notice}`,
`replay.controls.{play,pause,speed_1,speed_2,end,continue}`, `replay.paused.real_call`,
`replay.engine.*`, `replay.telegram.*`, `graveyard.bury.{offer,only_this,send,not_now,pending,failed}`,
`graveyard.family.<family>`, `graveyard.page.{title,empty,from_replay,caught_at,more}`,
`rehearsal.*`. Shared key (engine set, blocked task): `taar.telegram.replay`.

Secret: `GRAVEYARD_ADMIN_TOKEN`, random 32-byte hex, Keychain `keen.GRAVEYARD_ADMIN_TOKEN`, added
to `SECRET_NAMES`, `.dev.vars.example` and the tech steering list; optional in `Env`, so a Worker
without it answers 503 on admin routes and still serves the public page.

## Correctness Properties

### Property P42: Replay emits every turn once, in order, never early
*For any* demo script and any sequence of play, pause, speed, block, unblock, turn-done, end and
tick events with non-decreasing wall times, `timelineStep` emits turn indices 0, 1, 2, … in order
with no repeats; no turn is emitted while paused, blocked, ended or while the previous turn is
speaking; and each turn i > 0 is emitted at a play clock ≥ `prevStart + (t_i − t_{i−1}) × 1000 /
speed` and ≥ `prevEnd + 300`.
**Validates: Requirements 3.1, 3.4, 3.5**

### Property P43: no caller text reaches a tombstone
*For any* call history whose finals contain random marker strings (Latin, Devanagari, Tamil,
digits), the `CallSummary`, the tombstone body and the stored row contain no marker and only values
from their closed sets; and *for any* JSON body, `POST /api/graveyard` stores a row only when the
body passes `TombstoneSubmitSchema`, so no stored column holds a string outside its enum, a key
list or a date.
**Validates: Requirements 7.1, 7.2, 8.1, 8.2**

### Property P44: only owner-approved tombstones are public
*For any* interleaving of submissions, list calls, and approve and reject calls carrying the right
token, a wrong one (missing, empty, prefix, extension, one changed character, other case) or none,
the public list equals the rows approved with the right token and not later rejected; calls with a
wrong or missing token change no row; and no pending row is ever listed publicly.
**Validates: Requirements 9.1, 10.1**

### Property P20: rehearsal score stays in [0, 100] and safe behaviour never lowers it
*For any* behaviour list and any non-negative weights, `rehearsalScore` is an integer in [0, 100];
appending a `rite` or `hang_up` behaviour never lowers it; and replacing a `risky` behaviour with a
safe one never lowers it.
**Validates: Requirements 11.3**

P42 to P44 are new catalogue entries (task 1.1); P20 is already in the catalogue.

## Error Handling

| Case | Behaviour |
|---|---|
| Demo session fails (429, offline) | Local-only run, badge on, `replay.local_only`; no room, no family view |
| No voice for the script language | Text-only timing; the panel notes `replay.engine.no_voice` |
| Analyze 429 / timeout / cap reached | The station's scheduler rules; the panel shows the result honestly |
| `speechSynthesis` never ends | live-station's 20 s fallback resolves the turn |
| Popup blocked on Open the family view | Show the link and QR; Play stays available |
| Bury: token expired or 429 | `graveyard.bury.failed` calm sentence; the summary is dropped with the timer |
| Bad body or stored row | 400 / row skipped and logged by id only |
| Admin secret missing | 503 on admin routes; CLI names the Keychain entry and exits 1 |
| D1 unavailable | Bury fails calmly; `/graveyard` shows the empty state with a retry |

## Testing Strategy

- **Unit (Vitest):** `DemoScriptSchema`, `estimateRunS`, `validate-demo` rules on fixture files
  (overlap, citation, missed expectation); `stageTrail`; `guessFamily` examples per family and the
  tie rule; `indiaDay` across the 18:30 UTC boundary; `checkAdmin`; repo on the sqlite D1 adapter.
- **Property (fast-check, ≥ 100 runs):** P42 on `timelineStep` with generated scripts and event
  streams; P43 on `buildCallSummary` with marker generators and on the route with generated JSON
  bodies; P44 on the routes plus repo with generated interleavings and token mutations; P20 on
  `rehearsalScore`.
- **Integration:** `createApp(deps).request` for every graveyard route, limits through
  `createMemoryCounterStore`; a Replay run in jsdom with a fake `fetch`, fake socket and fake
  `speechSynthesis`, checking that finals reach `useStation` and traces reach the panel.
- **E2E (Playwright + axe):** `tests/e2e/replay.spec.ts`: default script at 2× with a fixed-rate
  fake voice, family view in a second tab, cut-in, taar banner, keen on both tabs within 120 s,
  label visible throughout, Hang up now pauses the timeline; `tests/e2e/graveyard.spec.ts`: bury
  after Replay, approve through the route with a test token, card on `/graveyard`; axe on both pages.
- **Owner checks:** time the judge path with real Chrome voices; confirm telemetry rows for a
  Replay in `/lab`; log both in docs/KIRO_LOG.md.

## Decisions to record (numbers assigned when added to docs/DECISIONS.md)

1. **Purpose-written demo scripts in `packages/corpus/demo/`.** Rejected: train (the lexicons and
   prompt examples came from it, so Replay would flatter the engine; length and family set by the
   random split), dev (used for tuning), heldout (forbidden).
2. **Replay is the station with a scripted source.** Rejected: a separate Replay pipeline (it would
   not prove the live path).
3. **Analyze cap of 8 per Replay run.** Rejected: the live cap of 40 (Groq's token limit, D40,
   would push most calls to the fallback anyway, and other users share it).
4. **Tombstones store keys, not paraphrase text.** Rejected: model or template paraphrase stored as
   text (a free-text column could carry caller words).
5. **Admin bearer token compared in constant time.** Rejected: Cloudflare Access (account setup and
   another dependency for one owner).
6. **Telegram in Replay is opt-in and blocked on a switchboard change.** Rejected: on by default (a
   real-looking taar to family about a fake call).
7. **Rehearsal reuses train scripts.** Rejected: ghosts from tombstones alone (they hold no lines).
