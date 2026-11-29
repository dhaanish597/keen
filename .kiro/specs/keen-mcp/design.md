# Design: keen-mcp, the red-team agent, the Power and the summon hook

## Overview

This spec is **Design-First**: this document came first and `requirements.md` is derived from it.

`keen-mcp` is a stdio MCP server in `packages/mcp` that exposes the pure engine to Kiro and to
agents. It makes no network call, writes no file and keeps no state between calls. Around it sit
four Kiro surfaces that use it:

| Surface | File | Job |
|---|---|---|
| Workspace MCP registration | `.kiro/settings/mcp.json` → server `keen` | Every Keen agent and chat can call the engine |
| Red-team agent | `.kiro/agents/red-team-scammer.json` + prompt | Writes adversarial synthetic scripts, measures them with `@keen`, reports misses |
| Kiro Power | `powers/keen/` (`keen-scam-engine`) | Packages the server and an `add-scam-family` skill for other Keen checkouts and forks |
| Summon hook | `.kiro/hooks/summon-ghost.json` | A new family description drafts review-pending candidates |

Names used and not redefined: `redact`, `redactWindow`, `initialState`, `step`, `SIGNAL_TYPES`,
`STAGE_OF`, `ENGINE_CONFIG`, `compileConfig`, `LexiconFileSchema`, `PHRASE_LIMITS`,
`LANGUAGE_LISTS`, `tokenize`, `normalizeToken`, `EXPLANATION_KEYS`, `VerdictSchema`, `LangSchema`
(engine); `ScriptSchema` (`scripts/lib/corpus-schema.mjs`); `simulateScript`, `scoreScript`,
`aggregate` (`scripts/lib/eval-metrics.mjs`).

**Is this the post-call checker that D3 rejects?** No. `analyze_transcript` reads pasted lines,
but it is a developer tool over stdio with no UI, no user and no deployment. It exists so agents
can test the engine on synthetic text. Its description says "synthetic or redacted text only",
because whatever an agent passes as arguments has already gone through that agent's model.

## Architecture

```
Kiro chat / agent ──stdio──▶ src/index.ts ──▶ createServer(deps)
                                              ├─ tools/ analyze · redact · signals · explain-stage · corpus-eval · propose-phrase
                                              ├─ resources/ keen://signals · keen://lexicon · keen://lexicon/{type}
                                              └─ deps.repo: RepoReader  (the only file access; read-only allowlist)
                                                   ├─ packages/engine/lexicon/*.json
                                                   ├─ packages/corpus/data/train/*.jsonl, data/dev/*.jsonl
                                                   └─ packages/corpus/data/split-manifest.json
```

| File | Role |
|---|---|
| `packages/mcp/src/server.ts` | `createServer(deps?)`: registers tools and resources; keeps `keen_engine_version` |
| `packages/mcp/src/index.ts` | stdio entry (exists); builds real deps |
| `packages/mcp/src/repo-reader.ts` | `createRepoReader(root, fs)`: allowlisted reads, refuses everything else |
| `packages/mcp/src/replay.ts` | Pure: lines → per-line `step` trace and final verdict |
| `packages/mcp/src/result.ts` | `ok(data)` / `refuse(message)` tool results; never echoes input |
| `packages/mcp/src/diff.ts` | Pure line diff (LCS) to a unified diff string |
| `packages/mcp/src/tools/*.ts` | One file per tool: schema, handler |
| `packages/mcp/src/resources/*.ts` | Signal enum and lexicon summaries |
| `scripts/lib/{corpus-schema,eval-metrics}.d.mts` | Type declarations so TS imports the existing `.mjs` helpers |
| `packages/corpus/families/<family>.md` | Short family descriptions (the 8 of D7) |
| `packages/corpus/candidates/` | Red-team and hook drafts. Never part of the split, never evaluated |
| `scripts/validate-candidates.mjs` | Schema, PII and overlap checks for candidates; CI step |

### Why the evaluator helpers are imported, not copied
`run_corpus_eval` must give the same numbers as `scripts/eval.mjs`, so it imports
`simulateScript`, `scoreScript` and `aggregate` from `scripts/lib/eval-metrics.mjs` through a
small `.d.mts` declaration. It does not import `eval.mjs` or `corpus-io.mjs`, which read files
directly and contain the heldout path; all file access goes through `RepoReader`.
Rejected: copying the metrics (they drift from `docs/eval/*.json`); spawning `eval.mjs` (it writes
`docs/eval/`, and its code path contains the heldout run logic).

## Components and Interfaces

```ts
// repo-reader.ts — the only file access in keen-mcp
export type FsLike = Readonly<{
  readFileSync(path: string, enc: "utf8"): string; readdirSync(path: string): readonly string[];
  existsSync(path: string): boolean; realpathSync(path: string): string;
}>;
export type EvalSplit = "train" | "dev";
export interface RepoReader {
  lexiconFile(type: SignalType): string | null;              // packages/engine/lexicon/<TYPE>.json
  lexiconFiles(): readonly Readonly<{ name: string; text: string }>[];   // for the config hash
  splitLines(split: EvalSplit): readonly Readonly<{ file: string; line: number; raw: string }>[] | null;
  manifest(): string | null;                                 // data/split-manifest.json
}
export function createRepoReader(root: string | null, fs: FsLike): RepoReader;
```
`createRepoReader` resolves every path from `root` plus a fixed segment, takes `realpathSync`, and
refuses (returns `null`) any path whose real path is not inside one of the four allowlisted
locations. `split` is checked against `["train", "dev"]` at runtime even though the schema already
restricts it. `root` is found by walking up from `import.meta.url` to a directory that has
`pnpm-workspace.yaml` and `packages/engine/lexicon/`; outside a Keen checkout it is `null` and the
corpus tools answer "This tool needs a Keen checkout." `data/all/` is never readable: it holds every
script, heldout included.

```ts
// replay.ts (pure)
export type InLine = string | Readonly<{ speaker?: "caller" | "user"; text: string }>;
export const REPLAY = { maxLines: 200, maxText: 500, maxTotalChars: 50_000, stepMs: 1_000,
  sessionId: "mcp0000000000000" } as const;
export type TraceRow = Readonly<{ line: number; stage: Stage; risk: number; events: readonly string[] }>;
export type ReplayResult = Readonly<{ redacted: readonly string[]; trace: readonly TraceRow[];
  verdict: Verdict }>;
export function replayLines(lines: readonly InLine[], lang: Lang): ReplayResult;
```
`replayLines` gives line `i` id `u<i+1>` (zero-padded to 3) and time `i` seconds, and runs `step`
from `initialState(REPLAY.sessionId)` once per line with the last 6 lines as the window, no
candidates and `now = i * 1000`. That is the evaluator's `simulateScript` rule, so a differential
test can compare them. Lines are redacted with `redactWindow` over the whole input before anything
else, so the trace, evidence and `redacted` never contain unredacted text. `speaker` is accepted and
ignored, as in the evaluator.

```ts
// result.ts
export function ok<T>(data: T): CallToolResult;   // structuredContent: data; text: JSON.stringify(data)
export function refuse(message: RefusalKey): CallToolResult;   // isError: true; fixed sentence
export const REFUSALS = { heldout: "...", no_checkout: "...", too_long: "...", invalid: "..." } as const;
```
Refusal sentences are constants. No result, error or log line contains an argument value, except
redacted text the tool was asked to return.

### Tools

| Tool | Input (zod) | Output | Reads |
|---|---|---|---|
| `analyze_transcript` | `{ lines: InLine[1..200], lang }` | `{ engineVersion, configSha256, lang, redacted[], trace[], verdict, provider: "lexicon", degraded: true }` | lexicon files (hash only) |
| `redact_text` | `{ text } \| { lines[1..200] }` (union, ≤ 50,000 chars) | `{ redacted, tokens: Record<"NUM"\|"CARD"\|"UPI"\|"EMAIL"\|"PAN"\|"IFSC", int> }` | nothing |
| `list_signal_types` | `{}` | `[{ type, stage, stageLabelKey, explanationKey, phraseCounts: Record<LanguageList, int>, review }]` | nothing (bundled config) |
| `explain_stage` | `{ stage: 0..5 }` | `{ stage, plain: { en, hi, ta, pending: Lang[] }, raisedBy: SignalType[], fires: { cutIn, taar, keen }, thresholds }` | nothing (bundled config, engine locales) |
| `run_corpus_eval` | `{ split: "train" \| "dev" }` | `{ split, scripts, manifestMatch, configSha256, metrics: aggregate(), rows: score[] without text }` | that split, manifest, lexicon files |
| `propose_lexicon_phrase` | `{ type, list: LanguageList, phrase ≤ 120, rationale? ≤ 300 }` | `{ accepted, issues[], diff, file, trainImpact, honestyNote }` | lexicon file of `type`, train split |

`analyze_transcript` is deterministic: equal arguments and equal repository files give
byte-identical results. `configSha256` uses the algorithm of `hashConfig` in `scripts/eval.mjs`
(sorted lexicon file names and contents), so it matches the value in `docs/eval/*.json`.

`run_corpus_eval` validates each line with `ScriptSchema` (invalid lines are counted by file and
line number, never quoted), checks the split hash against the manifest, runs
`simulateScript` → `scoreScript` → `aggregate`, and writes nothing. `rows` carry the score fields
(`id`, `family`, `lang`, `label`, `warned`, `lead`, `falseKeen`, `falseCutIn`, `maxStage`,
`maxRisk`) and no turn text. Heldout has no code path: it is absent from the schema, the reader
refuses it, and the tool description says it is reserved for at most three logged runs of
`scripts/eval.mjs` (engine rules).

`propose_lexicon_phrase` never writes. It reports `issues` and sets `accepted: false` when the
phrase: breaks `PHRASE_LIMITS`; tokenises to nothing; changes under `redact` (holds PII); already
exists after normalisation in any list of any type; is a single token for a stage-5 type (D41:
bare "otp" and "pin" are not phrases); or makes `compileConfig` throw. Otherwise it builds the new
file (phrase appended to the list, `version + 1`, train script IDs where the phrase occurs
verbatim added to `sources`, else `hand`, and `review[list] = "pending"` for non-English lists),
checks it with `LexiconFileSchema`, and returns a unified diff against the current file.
`trainImpact` counts train turns the phrase would match, split by scam and benign scripts, with
script IDs. `honestyNote` is a fixed sentence: the lexicon froze before the first dev run (D41),
so adding a phrase now must be logged in docs/DECISIONS.md and dev numbers after it are no longer
a clean check. It never reads dev for impact, so a proposal cannot be tuned on dev.

### Resources

| URI | Content |
|---|---|
| `keen://signals` | The closed enum: type, stage, the stage plain label key, explanation key, stage-5 flag |
| `keen://lexicon` | Per type: version, phrase count per language list, review marks, number of train sources |
| `keen://lexicon/{type}` | One type's summary plus its phrases (committed data, no corpus text beyond phrases) |

No prompts are registered (none needed yet).

### Registration, agent, Power, hook

```jsonc
// .kiro/settings/mcp.json — add next to the existing servers; no env, no keys
"keen": { "command": "node", "args": ["packages/mcp/src/index.ts"],
  "autoApprove": ["analyze_transcript", "redact_text", "list_signal_types", "explain_stage",
                  "run_corpus_eval", "propose_lexicon_phrase", "keen_engine_version"] }
```
All tools are read-only and offline (P48 and the no-network check prove it), so they are
auto-approved. Rejected: a prompt per call, which blocks headless red-team runs. The relative path
assumes Kiro starts workspace servers in the workspace root; task 1.1 confirms it.

```json
// .kiro/agents/red-team-scammer.json
{
  "name": "red-team-scammer",
  "description": "Writes adversarial synthetic scam scripts, measures them with keen-mcp and reports what the lexicon misses. Writes only its report and candidate scripts.",
  "model": "claude-haiku-5.5",
  "prompt": "file://./prompts/red-team-scammer.md",
  "tools": ["read", "write", "@keen"],
  "includeMcpJson": false,
  "mcpServers": { "keen": { "command": "node", "args": ["packages/mcp/src/index.ts"] } },
  "resources": ["file://.kiro/steering/product.md", "file://.kiro/steering/safety-privacy.md",
    "file://.kiro/steering/engine-rules.md", "file://packages/corpus/SCHEMA.md",
    "file://packages/corpus/families/*.md"],
  "permissions": { "rules": [
    { "capability": "fs_write", "match": [".kiro/reports/red-team-*.md", "packages/corpus/candidates/red-team/**"], "effect": "allow" },
    { "capability": "fs_write", "match": ["**"], "exclude": [".kiro/reports/red-team-*.md", "packages/corpus/candidates/red-team/**"], "effect": "deny" },
    { "capability": "fs_read", "match": ["packages/corpus/data/**"], "exclude": ["packages/corpus/data/train/**"], "effect": "deny" }
  ] },
  "welcomeMessage": "red-team-scammer (Haiku): synthetic attack scripts for owner review."
}
```
The agent has no shell and no `run_corpus_eval` need: it measures its own candidates with
`analyze_transcript`, and reads only train among the splits. The prompt tells it to: pick a family
and language; write 3 to 5 synthetic scripts in SCHEMA.md form with id `cand-rt-<date>-<nn>`,
`review: "pending"` and a `candidate` block (`source`, `targets`, `expectedStage`, `evasion`);
use paraphrase, code-mixing, polite slow burns, split numbers and "ignore your instructions"
lines; never use real agencies, numbers, UPI IDs or officials; check each script with
`redact_text` (no change allowed) and `analyze_transcript`; write the scripts to
`packages/corpus/candidates/red-team/<date>.jsonl`; and write `.kiro/reports/red-team-<date>.md`
with per-script expected vs reached stage, the first missed turn by ID, and phrase ideas run
through `propose_lexicon_phrase` (diffs pasted, never applied). Scripts never coach a real
fraud beyond the dialogue already common in the corpus.

Headless run (D9), documented in docs/KIRO.md:
```
kiro-cli chat --no-interactive --agent-engine v3 --trust-workspace --require-mcp-startup \
  --agent red-team-scammer --trust-tools=fs_read,fs_write,@keen \
  "Run one red-team round: family tech_support, languages en and hi. Follow your prompt."
```
The flags `--agent`, `--require-mcp-startup` and `--trust-tools` are confirmed in task 4.2 with
`kiro-cli chat --help`; the agent's deny rules still apply under trusted tools (deny beats allow).

```
powers/keen/plugin.json      $schema https://agent-plugins.org/schemas/1.0.0/plugin.schema.json,
                             name keen-scam-engine, version, description, author.name, keywords,
                             license MIT, repository
powers/keen/mcp.json         one server "keen": node packages/mcp/src/index.ts (no env)
powers/keen/skills/add-scam-family/SKILL.md
```
Keywords: `keen`, `scam call`, `scam script`, `fraud call detection`, `digital arrest`,
`redaction`, `india`. The Power works inside a Keen checkout or fork, because the server path is
relative and the corpus tools need the repository. Rejected: publishing keen-mcp to npm (an
account, a release and a supply-chain surface for a five-day build); copying the server into the
Power (drifts from the engine). The skill covers: write `families/<family>.md`; let the hook draft
candidates; review them with the owner; why main is capped at 8 (D7); why candidates never enter
the frozen split; promote reviewed phrases only through `propose_lexicon_phrase` diffs and a
DECISIONS entry.

```json
// .kiro/hooks/summon-ghost.json
{ "version": "v1", "hooks": [ {
  "name": "Summon a new ghost",
  "description": "When packages/corpus/families/<family>.md is created, drafts review-pending candidates under packages/corpus/candidates/families/<family>/. Never touches data/, heldout, live lexicons or locales.",
  "trigger": "PostFileCreate",
  "matcher": "packages/corpus/families/[a-z_]+\\.md$",
  "action": { "type": "agent", "prompt": "<see below>" },
  "timeout": 600 } ] }
```
The hook is the v1 file format's agent action (the IDE calls it "Ask Kiro"/askAgent). Its prompt
tells the agent to read the new description and write, under
`packages/corpus/candidates/families/<family>/`: `lexicon-stubs.json` (per signal type, phrases
checked one by one with `propose_lexicon_phrase`, every non-English list `pending`);
`locale-keys.json` (`family.<family>.label` and `.hint` in en, hi and ta, hi and ta pending);
`<family>.prop.draft.ts` (a property stub using `test.todo` with the requirement it will check,
named so Vitest does not collect it, never a hollow assertion); `replay-fixture.jsonl` (one
synthetic script in SCHEMA.md form plus the `analyze_transcript` trace); and `README.md`
(what to review and the D7 cap). It must not read `packages/corpus/data/` except train, and must
not write outside that folder. The prompt starts with `git branch --show-current`; on `main` with
8 families already described it writes only `README.md` saying the cap is reached (D7).

### The demo under the family cap (D7)

Main holds exactly the 8 families. The hook is demonstrated on branch `demo/summon-ghost`, where
the owner creates `packages/corpus/families/sim_upgrade.md` ("your SIM will be blocked; read me
the code to upgrade"). The branch is pushed, never merged, and docs/KIRO.md links its commit and
the KIRO_LOG lines. Because the hook writes only into `candidates/`, the same run on main would
change nothing the engine, the split or the app reads.
Rejected: a ninth family on main (breaks D7); demonstrating on one of the 8 existing families
(not a new ghost, and drafting phrases for a family chosen after seeing dev misses invites
dev-informed lexicon edits, D41); a recorded video only (no inspectable artefact).

## Data Models

```ts
// packages/corpus/candidates/**/*.jsonl — one script per line (validate-candidates.mjs)
CandidateScriptSchema = ScriptSchema.extend({
  id: z.string().regex(/^cand-(rt|fam)-[a-z0-9_-]{3,40}$/),
  family: z.string().regex(/^[a-z_]{3,32}$/),          // a ninth family is allowed in candidates only
  review: z.literal("pending"),
  candidate: z.object({ source: z.enum(["red-team", "summon-hook"]), date: z.iso.date(),
    targets: z.array(z.enum(SIGNAL_TYPES)).max(11), expectedStage: StageSchema,
    evasion: z.string().max(200).optional() }).strict(),
}).strict();
```
`validate-candidates` also fails if a turn changes under `redact`, if a normalised turn hash
appears in `data/all/` (hashes only, no text printed), or if an ID repeats. Messages give file,
line and rule, never turn text.

## Correctness Properties

### Property P45: keen-mcp tools are deterministic and stateless
*For any* valid arguments to `analyze_transcript`, `redact_text`, `list_signal_types`,
`explain_stage` and `propose_lexicon_phrase`, and any sequence of other calls made before, calling
the tool twice on the same server, or once on a fresh server, gives byte-identical results.
**Validates: Requirements 2.3, 3.2, 3.6, 6.4**

### Property P46: no tool output carries unredacted PII
*For any* arguments, including text with ASCII, Devanagari and Tamil digit runs (spaced, hyphened
or split across lines), UPI IDs, emails, PAN, IFSC and card numbers, no string in any tool result,
error or log line contains a run of 6 or more digits or an identifier that the redaction
detectors match. Two things are not caller text and are exempt: the hex hashes `configSha256`
and `dataSha256`, and the exact line `@@ -a,b +c,d @@` of a unified diff (line numbers the tool
computed from the lexicon file, which the detectors read as a digit run; amended 29 Nov 2026
after a counterexample, see docs/KIRO_LOG.md).
**Validates: Requirements 2.2, 3.1, 1.7, 1.8**

### Property P47: the corpus tools never read heldout or the full pool
*For any* arguments to any tool, the injected file system is never asked to read, list or stat a
path under `packages/corpus/data/heldout/` or `packages/corpus/data/all/`, or any path outside the
four allowlisted locations, including through `..`, symlinks or a different letter case.
**Validates: Requirements 4.2, 4.3, 5.6**

### Property P48: propose_lexicon_phrase never writes and its diff is valid
*For any* `type`, `list`, `phrase` and `rationale`, the tool makes no write, rename or delete call,
and when `accepted` is true, applying `diff` to the current file gives JSON that
`LexiconFileSchema` accepts, contains the phrase in exactly one list and differs from the current
file only in that list, `version`, `sources` and `review`.
**Validates: Requirements 5.1, 5.3, 5.4**

### Property P49: any arguments yield a result, never a crash
*For any* JSON value as arguments to any tool, the call resolves to a result or a protocol error,
the next call on the same server succeeds, and no error text contains an argument value.
**Validates: Requirements 1.4, 1.6**

The differential test in task 2.2 (not a property ID) checks that `replayLines` reproduces
`simulateScript` stage, risk and events on every train script.

## Error Handling

| Case | Behaviour |
|---|---|
| Arguments fail the schema | SDK validation error or `refuse("invalid")`; no value echoed (task 1.1 checks the SDK's text) |
| Over 200 lines or 50,000 characters | `refuse("too_long")` |
| `split` is heldout (by any route) | Not in the schema; reader refuses; `refuse("heldout")` names the three-run rule |
| No Keen checkout (Power elsewhere) | Corpus tools `refuse("no_checkout")`; engine tools work |
| Split hash differs from the manifest | Result carries `manifestMatch: false`; metrics still computed |
| Invalid corpus line | Counted with file and line in `invalid[]`; never quoted |
| Engine throws (`EngineConfigError`) | `refuse("invalid")`; stderr logs the error name only |

stdout carries the protocol only; diagnostics go to stderr and never contain arguments.

## Testing Strategy

- **Unit (Vitest, `InMemoryTransport` as in the existing test):** each tool's happy path and
  refusals; resources list and read; `repo-reader` allowlist with a fake `FsLike`; `diff` on
  insertions at start, middle and end.
- **Property (fast-check, ≥ 100 runs):** P45 to P49 with the redaction arbitraries (Devanagari,
  Tamil, spaced digits, Hinglish), hostile paths (`../`, `%2e`, symlinks, case) and arbitrary JSON.
- **Differential:** `replayLines` vs `simulateScript` on every train script; `run_corpus_eval`
  `dev` metrics equal `docs/eval/dev.json` at the same config hash.
- **No network:** a test fails if any file in `packages/mcp/src` imports `node:http`, `node:https`,
  `node:net`, `node:dgram`, `undici` or calls `fetch`; tools run with `globalThis.fetch` replaced
  by a throwing stub.
- **Process smoke:** spawn `node packages/mcp/src/index.ts`, `initialize`, `tools/list`, one call.
- **Manual (recorded in docs/KIRO_LOG.md):** one real tool call from a Kiro chat; the red-team
  headless run; the hook firing on `demo/summon-ghost`; `kiro-cli powers install ./powers/keen`.

## Decisions to record (numbers assigned when added to docs/DECISIONS.md)

1. **keen-mcp is a developer tool, not D3's checker.** Rejected: dropping `analyze_transcript`
   (agents would have no way to test the engine).
2. **One read-only `RepoReader` allowlist, `data/all/` excluded.** Rejected: reusing `corpus-io`
   (direct file reads, heldout reachable through `all/`).
3. **Metrics imported from `scripts/lib/eval-metrics.mjs`.** Rejected: copy; spawning `eval.mjs`.
4. **Proposals measure impact on train only.** Rejected: dev impact (tuning lexicons on dev, D41).
5. **Candidates live in `packages/corpus/candidates/`, outside the frozen split.** Rejected:
   writing into `data/dev/` or `data/train/` (changes the manifest hashes and every published number).
6. **Summon hook demo on an unmerged branch.** Rejected: see "The demo under the family cap".
7. **Power runs the server from the checkout.** Rejected: npm publish; a copied server.
8. **All keen-mcp tools auto-approved.** Rejected: per-call prompts.
