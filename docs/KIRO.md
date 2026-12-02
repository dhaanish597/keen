<!-- draft: owner review -->
# How Keen uses Kiro

Keen was built in Kiro, mostly by project agents working through specs, with hooks and steering
holding the rules in place. This file follows the Kiroween prompts. Decisions are in
[DECISIONS.md](DECISIONS.md); property failures, mutation checks and manual runs are in
[KIRO_LOG.md](KIRO_LOG.md).

## At a glance

| Kiro feature | In this repo |
|---|---|
| Specs | 18 <!-- claim: kiro.specs.total --> under `.kiro/specs/`: 11 <!-- claim: kiro.specs.feature --> feature specs (9 <!-- claim: kiro.specs.requirements_first --> requirements-first, 2 <!-- claim: kiro.specs.design_first --> design-first) and 7 <!-- claim: kiro.specs.bugfix --> bugfix specs. The feature specs hold 124 <!-- claim: kiro.requirements.total --> requirements with 564 <!-- claim: kiro.acceptance_criteria.total --> acceptance criteria. The property catalogue holds 60 <!-- claim: kiro.properties.total --> correctness properties, P01 to P60 |
| Hooks | 9 <!-- claim: kiro.hooks.files --> files under `.kiro/hooks/`, holding 12 <!-- claim: kiro.hooks.entries --> hook entries: 6 <!-- claim: kiro.hooks.trigger.PreToolUse --> PreToolUse, 3 <!-- claim: kiro.hooks.trigger.PostFileSave --> PostFileSave, 1 <!-- claim: kiro.hooks.trigger.PostFileCreate --> PostFileCreate, 1 <!-- claim: kiro.hooks.trigger.PostTaskExec --> PostTaskExec and 1 <!-- claim: kiro.hooks.trigger.SessionStart --> SessionStart |
| Steering | 10 <!-- claim: kiro.steering.total --> under `.kiro/steering/`: 4 <!-- claim: kiro.steering.inclusion.always --> always, 4 <!-- claim: kiro.steering.inclusion.fileMatch --> fileMatch, 1 <!-- claim: kiro.steering.inclusion.auto --> auto, 1 <!-- claim: kiro.steering.inclusion.manual --> manual |
| Custom agents | 8 <!-- claim: kiro.agents.total --> under `.kiro/agents/`, prompts in `.kiro/agents/prompts/`. Models: 3 <!-- claim: kiro.agents.model.claude-haiku-5.5 --> haiku, 3 <!-- claim: kiro.agents.model.claude-opus-5.5 --> opus, 2 <!-- claim: kiro.agents.model.claude-sonnet-5.5 --> sonnet |
| MCP | Servers `context7`, `cloudflare-docs`, `playwright` and `keen` in `.kiro/settings/mcp.json`. `keen` is Keen's own keen-mcp, with 7 <!-- claim: keen_mcp.tools --> tools |
| Powers | `powers/keen/` (`keen-scam-engine`) |
| Reports | `.kiro/reports/`: privacy, security, accessibility, integration review, red-team and release audit |

Every number in this file comes from [claims.json](claims.json). The marker next to each number
names its claim. `node scripts/claims.mjs` recomputes the claims, and `node scripts/claims.mjs
--check` reports repository facts on file that no longer match the repository.

`git log` showed 377 <!-- claim: git.commits.total --> commits at commit `d0f00d7` <!-- claim: git.commit -->. Later commits are not counted.
Commits cite the spec they belong to:

| Spec tag | Commits |
|---|---|
| scam-engine | 49 <!-- claim: git.commits.spec.scam-engine --> |
| replay-graveyard | 35 <!-- claim: git.commits.spec.replay-graveyard --> |
| guardian-switchboard | 29 <!-- claim: git.commits.spec.guardian-switchboard --> |
| redaction-privacy | 28 <!-- claim: git.commits.spec.redaction-privacy --> |
| live-station | 25 <!-- claim: git.commits.spec.live-station --> |
| keen-mcp | 22 <!-- claim: git.commits.spec.keen-mcp --> |
| calm-accessibility | 29 <!-- claim: git.commits.spec.calm-accessibility --> |
| ai-signal-layer | 19 <!-- claim: git.commits.spec.ai-signal-layer --> |
| seance-view | 19 <!-- claim: git.commits.spec.seance-view --> |
| ops-hardening | 26 <!-- claim: git.commits.spec.ops-hardening --> |
| the-keen | 18 <!-- claim: git.commits.spec.the-keen --> |
| bugfix-room-wipe-and-split-numbers | 7 <!-- claim: git.commits.spec.bugfix-room-wipe-and-split-numbers --> |
| bugfix-station-room-sync | 4 <!-- claim: git.commits.spec.bugfix-station-room-sync --> |
| bugfix-secret-word-mask | 3 <!-- claim: git.commits.spec.bugfix-secret-word-mask --> |
| bugfix-taar-stage-label | 3 <!-- claim: git.commits.spec.bugfix-taar-stage-label --> |
| bugfix-keen-card-self-close | 2 <!-- claim: git.commits.spec.bugfix-keen-card-self-close --> |
| bugfix-stale-station-snapshot | 3 <!-- claim: git.commits.spec.bugfix-stale-station-snapshot --> |
| bugfix-android-device | 5 <!-- claim: git.commits.spec.bugfix-android-device --> |
| `[setup]` | 5 <!-- claim: git.commits.spec.setup --> |
| `[specs]` (spec authoring) | 5 <!-- claim: git.commits.spec.specs --> |
| `[release]` | 6 <!-- claim: git.commits.spec.release --> |

The counts are trailing tags in commit subjects. One commit can carry two tags, and
2 <!-- claim: git.commits.untagged --> commit (the first) carries none, so the rows are a guide, not an exact partition.

## Vibe coding

Chat sessions were used for the parts that needed a quick answer before a spec could be written:

- The model spike. Live calls to Groq and Workers AI settled the model IDs, the output shape and
  `reasoning_effort: "low"` (D13, D39, D40).
- The speech spike. A hidden `/spike` page tried Web Speech, the cut-in and self-echo. It only
  flagged echoes; live-station later drops them (D31).
- Checking that hooks fire. A live V3 session showed the secret guard blocking a fake key and the
  `.kiro` guard blocking a `.gitignore` edit (D9).

Everything that shipped after the spike went through a spec.

## Spec-driven development

There are 11 <!-- claim: kiro.specs.feature --> feature specs and 7 <!-- claim: kiro.specs.bugfix --> bugfix specs, 18 <!-- claim: kiro.specs.total --> in all. Of the feature specs, 2 <!-- claim: kiro.specs.design_first --> (ai-signal-layer
and keen-mcp) were written design-first, because the provider ladder and the MCP tool surface were
clearer as designs. The other 9 <!-- claim: kiro.specs.requirements_first --> were requirements-first: scam-engine, redaction-privacy, live-station,
guardian-switchboard, seance-view, the-keen, replay-graveyard, calm-accessibility and
ops-hardening. Between them they hold 124 <!-- claim: kiro.requirements.total --> requirements and 564 <!-- claim: kiro.acceptance_criteria.total --> numbered acceptance criteria.

Each `design.md` names the properties it must satisfy, from the catalogue in
`.kiro/steering/pbt-honesty.md`. Properties run with fast-check through `@fast-check/vitest`.

Properties failed for real, and each failure is logged with its seed and shrunk counterexample:

| Log entry | Property | What was wrong | Fix |
|---|---|---|---|
| the-keen T4.1 | P36 | The code: the secret-word mask threw on a word containing `-` | Code fixed, counterexamples pinned |
| guardian-switchboard T7.4 | P25 | The generator: HTTP strips leading and trailing spaces from a header, so `secret ` is the secret | Generator fixed, regression test added |
| guardian-switchboard T4.2 | P17 | The harness: one alert on two channels was counted twice | Harness fixed, property unchanged |
| keen-mcp T3.4 | P46 | The spec: diff hunk headers read as digit runs | Requirement narrowed first, then the test (D68) |
| ops-hardening T2.4 | P56 | The test: it parsed the body of a HEAD answer | Test skips body checks for HEAD only |

One defect was found by review before any property ran (redaction-privacy T4.1, D22). Many entries
are mutation checks: a rule was broken on purpose for one run to see whether the property would
catch it, and then restored. They are labelled as mutation checks in the log, and none of them is a
failure of committed code.

### Bugfix specs
After the feature specs landed, two read-only reviews of the integrated build found defects: the
integration review (`.kiro/reports/integration-review-2026-11-29.md`) and an independent run of the
privacy auditor (`.kiro/reports/privacy-audit-independent-2026-11-29.md`). Each defect went into a
bugfix spec: `bugfix.md` (current behaviour, expected behaviour, unchanged behaviour, root cause)
and a `tasks.md` that starts with a failing test, then the fix, then verification. The reviews
found these mainly by reading the code. No property that was already running failed on any of
them, and in two cases an existing property could not have: P36 generated the secret word in the
script it was stored in, and P24 covered only numbers that do not cross an utterance boundary.
Each fix added a regression property or example, written first and run red against the unfixed
code. Those runs, with seeds and counterexamples, are in KIRO_LOG.md.

| Spec | Finding | What was wrong |
|---|---|---|
| bugfix-keen-card-self-close | integration review H1 | A recogniser error (microphone lost) closed the keen card or the hang-up prompt with no hold |
| bugfix-stale-station-snapshot | integration review H2 | The reload snapshot was not tied to a session, and Replay shared it, so a new call inherited "cut-in spoken" and "keen fired" and the station stayed silent |
| bugfix-station-room-sync | integration review M1, M2 | The station resent every alert on each reconnect (Telegram guardians got another taar after each network blip), and ignored the room ending its session |
| bugfix-room-wipe-and-split-numbers | integration review M3, M4 | A failed `deleteAll()` left an ended session alive with its transcript, and the room redacted each utterance alone, so a number split across two utterances could pass |
| bugfix-secret-word-mask | independent privacy audit H1 | The secret-word mask matched only the stored spelling, so the word reached the model, the room and the séance when written in another script, misspelled or split across finals |
| bugfix-taar-stage-label | integration review L1 | A taar raised by risk alone was labelled stage 3, "told to keep it secret", although nobody had asked for secrecy |
| bugfix-android-device | Samsung F15 device check | On Android the stage-3 cut-in was silent the first time (the voice list is empty until asked for once), speech the recogniser never marked final was dropped, and the pair step never showed that a family member had paired |

The integration review also listed lower findings. Some were fixed inside these specs and the rest
by other lanes. The fixes ran as lanes in the same working tree, like the rest of the build.

Decisions that changed a spec, or answered its open questions, went into DECISIONS.md with the
rejected option (for example D52, D79, D89).

## Agent hooks

| Hook | Trigger | What it does |
|---|---|---|
| `secret-guard` | PreToolUse (write, shell) | Blocks a write or command that contains a key format or the exact value of a `keen.*` Keychain secret |
| `heldout-guard` | PreToolUse (write, shell) | Blocks any change inside `packages/corpus/data/heldout/` |
| `kiro-dir-guard` | PreToolUse (write, shell) | Blocks `.gitignore` edits that would ignore `.kiro` |
| `size-guard` | PostFileSave (`.ts`, `.tsx`, `.mjs`) | Files at most 300 lines, functions at most 40 |
| `engine-tests-on-save` | PostFileSave (engine) | Runs the engine unit and property tests |
| `i18n-parity` | PostFileSave (locales) | en, hi and ta keep identical keys and placeholders (P21) |
| `session-context` | SessionStart | Adds the owner's local build status to the agent's context when it exists |
| `task-evidence-log` | PostTaskExec | Appends the task and changed files to KIRO_LOG.md |
| `summon-ghost` | PostFileCreate (agent hook) | Drafts review-pending materials for a new scam family |

The guards exit with code 2, which blocks the tool call. Headless CLI runs need
`--agent-engine v3 --trust-workspace`, or hooks do not fire (D9). CI runs the same secret scan and
size checks, so a run without hooks is still caught.

## Steering

| File | Inclusion | Covers |
|---|---|---|
| `product.md` | always | Vocabulary, scope, tone, honest limits, the numbers rule |
| `tech.md` | always | Stack, the $0 rule, providers, secrets, commands |
| `structure.md` | always | Layout, size limits, purity, commit format |
| `safety-privacy.md` | always | Data rules, model-call rules, behaviour on a live call |
| `engine-rules.md` | fileMatch: engine, corpus | Signals, stages, thresholds, redaction, evaluation honesty |
| `worker-rules.md` | fileMatch: worker | Routes, AI router, session room, limits, Telegram |
| `ui-design.md` | fileMatch: web `src` | Night Exchange design, escalation, motion, accessibility, audio |
| `i18n.md` | fileMatch: locales | Keys, placeholders, pending review |
| `pbt-honesty.md` | auto | How to write properties and how to handle a failing one |
| `release-audit.md` | manual | The submission checklist |

The steering is what kept parallel agents consistent: the same vocabulary, the same error
envelope, and the same refusal to weaken a property.

## MCP

The workspace registers `context7` (library docs), `cloudflare-docs`, `playwright`
(used by the accessibility work) and `keen`, Keen's own server.

### keen-mcp

`packages/mcp` is a stdio MCP server that wraps the pure engine. It makes no network call, writes
no file and keeps no state. It registers 7 <!-- claim: keen_mcp.tools --> tools: `keen_engine_version`,
`analyze_transcript`, `redact_text`, `list_signal_types`, `explain_stage`, `run_corpus_eval`
(train and dev only) and `propose_lexicon_phrase` (returns a diff, never writes). Resources:
`keen://signals`, `keen://lexicon`, `keen://lexicon/{type}`. Properties P45 to P49 cover it.

The workspace registers it in `.kiro/settings/mcp.json` as `node packages/mcp/src/index.ts`
with all 7 <!-- claim: keen_mcp.tools --> tools auto-approved. Kiro starts workspace MCP servers in the workspace root, so
the relative path works. On the author's machine `node` resolves to `~/.local/bin/node` (a
standard Node 24 build that can load native addons); the registration says plain `"node"` so any
standard Node 24 on the PATH works.

keen-mcp is a developer tool over stdio, not the post-call checker that D3 ruled out (D60). It
reads files through one allowlist that excludes the held-out split and `data/all/` (D61).

### Red-team agent

`.kiro/agents/red-team-scammer.json` (Haiku) writes synthetic scam scripts, measures them with
the `@keen` tools and writes a report. It may write only `.kiro/reports/red-team-*.md` and
`packages/corpus/candidates/red-team/**`, and may read only the train split. Headless run
(D9; flags confirmed with `kiro-cli chat --help`, kiro-cli 3.7.1):
```
kiro-cli chat --no-interactive --agent-engine v3 --trust-workspace --require-mcp-startup \
  --agent red-team-scammer --trust-tools=fs_read,fs_write,@keen \
  "Run one red-team round: family tech_support, languages en and hi. Follow your prompt."
```
`--require-mcp-startup` exits with code 3 if an enabled MCP server fails to start.
`--trust-tools` takes tool names, `@server` or `@server/tool`. The agent's deny rules still
apply to trusted tools. Candidates are never part of the split; `pnpm validate-candidates`
checks them. The first run (29 Nov 2026) produced
`.kiro/reports/red-team-2026-11-29.md` and `packages/corpus/candidates/red-team/20261129.jsonl`.
The counts in this paragraph are from that report. In that round Keen reached stage 5 on two of three scripts and stopped at stage 4 on a romanised
Hindi script that said "screen share wala tool". The four phrase proposals were not applied.

## Powers

`powers/keen/` (`keen-scam-engine`, author Dhaanish, repository https://github.com/dhaanish597/keen)
packages the server and an `add-scam-family` skill. It runs the server from the checkout, so it
suits forks; this repo already registers `keen`, so install it only in forks
(`kiro-cli powers install ./powers/keen`). Install and uninstall were checked with kiro-cli
(KIRO_LOG keen-mcp T6.1). The IDE keyword-activation check is still an owner step.

### The summon-a-ghost hook

`.kiro/hooks/summon-ghost.json` fires when `packages/corpus/families/<family>.md` is created and
drafts review-pending candidates under `packages/corpus/candidates/families/<family>/`. It cannot
write to `data/`, the live lexicons, locales or tests. Main keeps exactly 8 <!-- claim: corpus.families --> families (D7), so the
demo ninth family `sim_upgrade` lives on the branch `demo/summon-ghost`, which is never merged.
The hook fired there in a headless CLI V3 session: commit `6330f7e` on that branch holds the
drafts, and KIRO_LOG.md (keen-mcp T7.2) holds the run notes.

## CLI and custom agents

Each agent pins a model by job (D10, updated by D102):

| Agent | Model | Job |
|---|---|---|
| keen-architect | claude-opus-5.5 | Design, engine rules, prompts, decision records |
| keen-builder | claude-sonnet-5.5 | Implementation of spec tasks |
| keen-scribe | claude-haiku-5.5 | Bulk drafts: corpus, fixtures, documentation |
| privacy-auditor | claude-opus-5.5 | Read-only privacy audit |
| keen-security-reviewer | claude-opus-5.5 | Read-only security review |
| a11y-auditor | claude-sonnet-5.5 | Accessibility review |
| release-auditor | claude-haiku-5.5 | Submission checklist |
| red-team-scammer | claude-haiku-5.5 | Adversarial synthetic scripts through keen-mcp |

Auditors and the red-team agent have write rules that allow only their report folders. Agents are
JSON files; Kiro CLI 3.7 did not pick up Markdown agent configs (D10).

### Parallel lanes in one working tree

Most of the build ran as parallel sub-agent lanes in one checkout, one lane per spec. Each lane
owned a set of files, worked one task at a time, and committed each task on its own with the task
and spec in the message (`feat(engine): T3.2 ... [scam-engine]`). When a lane needed a change in a
file another lane owned, it wrote a decision and left the change to the owner of the file (D27,
D58, D81, D100).

## What worked and what did not

Worked:

- Properties caught real bugs, including one in the code (P36) and several in tests and harnesses.
  The rule "do not weaken a property to make it pass" held: each fix says which of code, test or
  spec was wrong.
- The guard hooks were shown to block a fake key and a `.kiro` ignore rule in a live session (D9).
- Steering files kept 8 <!-- claim: kiro.agents.total --> agents using the same terms and the same rules.
- keen-mcp let the red-team agent measure the engine without touching the held-out split.

Did not work, or not yet:

- Lanes in one working tree got in each other's way. Ticking task checkboxes in a shared
  `tasks.md` clashed between lanes, and several lanes made separate catch-up commits that only
  tick tasks. A Vite reload caused by another lane's save could reset a station page in the middle
  of an E2E run (D88), and lanes shared `test-results/` (D92).
- Some work that belongs to another lane is still open: 16 `console.*` calls wait for their owners
  (D81), and three routes still carry extra live regions (D100).
- A review sub-agent was started without file tools, so it could not read the code. The privacy and
  security reports were then written by the builder agent following the auditor prompts. The
  auditor agents themselves have not yet been run headless (D83 and the report headers).
- The `task-evidence-log` hook has not written an entry. KIRO_LOG.md holds no hook-written line, so
  every entry there was written by an agent or by hand.
- The red-team agent's write-deny rule has not been shown to fire, because the agent declined the
  forbidden write on its own (D70).
- The Hindi and Tamil strings, lexicon lists, corpus scripts and demo calls were drafted by a model
  and are still waiting for a fluent speaker's review. The demo build strips them and shows English
  (D95), and Rehearsal has English ghosts only (D87).
- Held-out evaluation has not run yet (`docs/eval/heldout-runs.json`).
