# Requirements: keen-mcp

## Introduction

This spec was written **Design-First**: `design.md` came first, and these requirements were
derived from it. They cover the stdio MCP server `keen-mcp` in `packages/mcp`, which exposes the
pure engine to Kiro and agents with no network calls and no writes, and four Kiro surfaces built
on it: the workspace registration of `keen`, the `red-team-scammer` agent and its headless run,
the Kiro Power `keen-scam-engine`, and the "summon a new ghost" hook. keen-mcp is a developer tool
with no user interface, so it is not the post-call checker that D3 rejects.

## Glossary

- **Refusal**: a tool result with `isError: true` and one fixed sentence from `REFUSALS`.
- **RepoReader**: the only file access in keen-mcp, read-only, limited to the allowlist.
- **Allowlist**: `packages/engine/lexicon/*.json`, `packages/corpus/data/{train,dev}/*.jsonl` and
  `packages/corpus/data/split-manifest.json`.
- **Candidate**: a draft under `packages/corpus/candidates/`, pending owner review, never part of
  the split and never evaluated.
- **Family description**: `packages/corpus/families/<family>.md`, a short plain description.

## Requirements

### Requirement 1: Server and transport

**User Story:** As an agent, I want a local engine server that cannot reach the network and
returns only redacted text, so that using it never spreads a caller's words.

#### Acceptance Criteria

1. `createServer(deps?)` SHALL return an `McpServer` named `keen` with the engine version, AND
   `src/index.ts` SHALL connect it to `StdioServerTransport`.
2. `packages/mcp/src` SHALL NOT import `node:http`, `node:https`, `node:net`, `node:dgram` or
   `undici` or call `fetch`, AND a test SHALL fail if it does.
3. stdout SHALL carry protocol messages only; stderr SHALL carry error names only.
4. WHEN a tool receives any JSON value as arguments, THE server SHALL answer with a result or a
   protocol error, AND the next call SHALL succeed (P49).
5. THE existing `keen_engine_version` tool SHALL keep working.
6. Refusals and errors SHALL be fixed sentences without argument values (P49).
7. Log lines SHALL NOT contain argument values or corpus text (P46).
8. EVERY string in every result SHALL be free of unredacted PII (P46). The hex hashes and the
   `@@ -a,b +c,d @@` header lines of a unified diff hold no caller text and are exempt.

### Requirement 2: analyze_transcript

**User Story:** As the red-team agent, I want to run lines through the real engine, so that I can
see which stage a script reaches and where it is missed.

#### Acceptance Criteria

1. THE tool SHALL accept `{ lines, lang }`: 1 to 200 lines, each a string or `{ speaker?, text }`
   of 1 to 500 characters, at most 50,000 in total; longer input SHALL get the `too_long` refusal.
2. THE tool SHALL apply `redactWindow` to all lines first, AND no result string SHALL contain
   unredacted PII (P46).
3. Equal arguments and equal repository files SHALL give byte-identical results, whatever was
   called before (P45).
4. THE tool SHALL run `step` once per line from `initialState` with the last 6 lines, no
   candidates and line `i` at `i` seconds, matching `simulateScript` on every train script.
5. THE result SHALL hold `engineVersion`, `configSha256` (the `scripts/eval.mjs` algorithm), the
   redacted lines, a per-line trace (stage, risk, events), the final verdict with evidence and
   explanation keys, `provider: "lexicon"` and `degraded: true`.
6. THE tool description SHALL say it takes synthetic or already redacted text only.

### Requirement 3: redact_text, list_signal_types and explain_stage

**User Story:** As an agent, I want to check drafts for PII and read the signal enum and stage
rules from the engine itself, so that I neither leak identifiers nor guess rules.

#### Acceptance Criteria

1. `redact_text` SHALL accept `{ text }` or `{ lines }` and return the redacted text or lines with a
   count per token type (`NUM`, `CARD`, `UPI`, `EMAIL`, `PAN`, `IFSC`) (P46).
2. `redact_text` SHALL be deterministic (P45).
3. WITH `lines`, `redact_text` SHALL use `redactWindow`, so that a number split across lines is caught.
4. `list_signal_types` SHALL return the 11 signal types with stage, explanation key, phrase count
   per language list and review marks from the bundled config.
5. `explain_stage` SHALL take a stage 0 to 5 and return its plain label in en, hi and ta with the
   pending languages, the signal types that raise it, whether cut-in, taar and the keen fire, and
   the thresholds from `weights.json`.
6. `list_signal_types` and `explain_stage` SHALL read no file and SHALL be deterministic (P45).

### Requirement 4: run_corpus_eval

**User Story:** As the owner, I want train and dev metrics from inside Kiro, so that agents can
check the engine without touching heldout.

#### Acceptance Criteria

1. THE tool SHALL accept `split` of `train` or `dev` only.
2. A request for heldout by any route SHALL get the `heldout` refusal, naming the three-run rule of
   `scripts/eval.mjs`, AND no path under `data/heldout/` SHALL be read, listed or stat'ed (P47).
3. THE tool SHALL NOT touch `data/all/` or any path outside the allowlist (P47).
4. THE metrics SHALL equal those of `scripts/eval.mjs` for the same split and configuration.
5. THE result SHALL hold metrics and per-script score rows by ID, and no turn text.
6. THE result SHALL say whether the split hash matches the manifest, AND SHALL list invalid lines
   by file and line number only.
7. THE tool SHALL write no file.

### Requirement 5: propose_lexicon_phrase

**User Story:** As the owner, I want phrase suggestions as diffs I review, so that no agent edits
the lexicon behind my back.

#### Acceptance Criteria

1. THE tool SHALL make no write, rename or delete call (P48).
2. THE tool SHALL return `accepted: false` with issues WHEN the phrase breaks `PHRASE_LIMITS`,
   tokenises to nothing, changes under `redact`, already exists after normalisation in any list,
   is one token for a stage-5 type (D41), or makes `compileConfig` throw.
3. WHEN accepted, THE tool SHALL return a unified diff against `lexicon/<TYPE>.json` that applies
   cleanly and yields a file `LexiconFileSchema` accepts (P48).
4. THE proposed file SHALL differ only in the chosen list, `version + 1`, `sources` (train IDs
   holding the phrase verbatim, else `hand`) and `review[list] = "pending"` off English (P48).
5. THE result SHALL include `trainImpact` (train turns matched, scam vs benign, with script IDs),
   AND THE tool SHALL NOT measure impact on dev.
6. THE tool SHALL read only the lexicon files and the train split (P47).
7. THE result SHALL include the fixed `honestyNote` (lexicon frozen before dev, D41).

### Requirement 6: Resources

**User Story:** As an agent, I want the enum and lexicon summaries as resources, so that I can
load them into context once.

#### Acceptance Criteria

1. `keen://signals` SHALL list the signal enum with stage, label key, explanation key and stage-5 flag.
2. `keen://lexicon` SHALL list per type the version, phrase counts per list, review marks and the
   number of train sources.
3. `keen://lexicon/{type}` SHALL return one type's summary and phrases; an unknown type SHALL be a
   not-found error.
4. Resource reads SHALL be deterministic (P45).

### Requirement 7: Workspace registration

**User Story:** As a Kiro user in this repo, I want `keen` available in every chat.

#### Acceptance Criteria

1. `.kiro/settings/mcp.json` SHALL register `keen` as `node packages/mcp/src/index.ts` with no
   environment or keys, keeping the existing servers and the owner's local edits.
2. THE entry SHALL auto-approve the seven keen-mcp tools.
3. ONE call from a Kiro chat SHALL be recorded in docs/KIRO_LOG.md.

### Requirement 8: red-team-scammer agent

**User Story:** As the owner, I want a cheap agent that attacks the engine with synthetic scripts,
so that I find lexicon gaps without touching dev or heldout.

#### Acceptance Criteria

1. `.kiro/agents/red-team-scammer.json` SHALL use `claude-haiku-5.5`, tools `read`, `write` and
   `@keen` only, `includeMcpJson: false` and its own `keen` server entry.
2. IT SHALL write only to `.kiro/reports/red-team-*.md` and `packages/corpus/candidates/red-team/**`,
   AND SHALL be denied reads under `packages/corpus/data/` except `train/`.
3. ITS prompt SHALL require synthetic SCHEMA.md scripts with `cand-rt-` IDs, `review: "pending"`
   and a `candidate` block; no real agencies, numbers, UPI IDs or officials; a `redact_text` check
   with no change; one `analyze_transcript` run per script; and a report of expected vs reached
   stage, first missed turn and `propose_lexicon_phrase` diffs, never applied.
4. `kiro-cli agent validate` SHALL accept the agent.
5. docs/KIRO.md SHALL document a headless run with `kiro-cli chat --no-interactive --agent-engine
   v3 --trust-workspace` (D9) and the agent, MCP-startup and trusted-tool flags confirmed by `--help`.
6. ONE headless run SHALL produce a report and a candidates file, committed after owner review.

### Requirement 9: Kiro Power keen-scam-engine

**User Story:** As a builder in a Keen fork, I want the engine as a Power that Kiro activates when
I talk about scam calls.

#### Acceptance Criteria

1. `powers/keen/plugin.json` SHALL carry `$schema` `https://agent-plugins.org/schemas/1.0.0/plugin.schema.json`,
   `name: "keen-scam-engine"`, `version`, `description`, `author.name`, `keywords`, `license`, `repository`.
2. `powers/keen/mcp.json` SHALL start keen-mcp with no keys.
3. `powers/keen/skills/add-scam-family/SKILL.md` SHALL describe the family workflow, the cap of 8
   on main (D7), the frozen split and promotion only through reviewed diffs.
4. `kiro-cli powers install ./powers/keen` and one keyword activation in the IDE SHALL be recorded
   in docs/KIRO_LOG.md.

### Requirement 10: Summon a new ghost hook and candidate checks

**User Story:** As the owner, I want a new family description to draft its first materials, so
that adding a ghost starts from a checked skeleton.

#### Acceptance Criteria

1. `.kiro/hooks/summon-ghost.json` SHALL fire on `PostFileCreate` for
   `packages/corpus/families/<family>.md` with an agent action.
2. THE hook SHALL write only under `packages/corpus/candidates/families/<family>/`: lexicon stubs
   checked by `propose_lexicon_phrase`, locale keys (hi and ta pending), a `.prop.draft.ts` stub
   using `test.todo`, a Replay fixture with its `analyze_transcript` trace, and a README.
3. THE hook SHALL NOT read `packages/corpus/data/` except train, AND SHALL NOT write to `data/`,
   live lexicons, locales or tests.
4. ON `main` with 8 families described, THE hook SHALL write only a README saying the cap is
   reached (D7).
5. THE demo SHALL run on branch `demo/summon-ghost` with a ninth family, never merged, linked from
   docs/KIRO.md.
6. `pnpm validate-candidates` SHALL check every candidate against `CandidateScriptSchema`, in CI.
7. IT SHALL fail WHEN a turn changes under `redact`, a normalised turn hash appears in
   `data/all/`, or an ID repeats, with messages giving file, line and rule, never text.
8. THE eval and split scripts SHALL never read `packages/corpus/candidates/`.

## Analysis notes

Pass run on 29 Nov 2026 against the steering files, D3, D7, D9, D10, D41 and D42, the
ai-signal-layer, scam-engine and replay-graveyard specs, `packages/mcp/src`, `scripts/eval.mjs`
and the existing agents and hooks. Fixed in place:

1. **`data/all/` leaks heldout (4.3, 5.6).** It holds all 120 scripts, heldout included, so the
   reader excludes it as well as `heldout/`.
2. **Dev-tuned phrases (5.5, 8.2).** Measuring proposals on dev would tune the lexicon on dev
   (D41). Impact is train-only, and the red-team agent cannot read dev.
3. **Candidates cannot go into `data/dev/`.** The split is frozen by hash in `split-manifest.json`;
   candidates live outside it and are never evaluated (10.8).
4. **D3 conflict (2.6).** `analyze_transcript` reads pasted text, but as a developer tool with no
   UI; its arguments have already passed through the calling agent's model, so it warns.
5. **Hook output on main (10.2, 10.4).** Writing into lexicons, locales and tests would bypass
   review and P21, and a stub with assertions would be hollow (pbt-honesty). Drafts go to
   `candidates/`; the stub uses `test.todo`.
6. **Determinism needed a fixed clock (2.3, 2.4):** time is the line index, the session ID fixed.
7. **"askAgent".** The v1 hook file format names it `"type": "agent"` (10.1).

Checked and left as is: all seven tools are auto-approved because none writes or calls the
network (P48, 1.2); `explain_stage` returns locale text because keen-mcp output is for developers;
the comment in `server.ts` naming old tools is replaced in task 2.1.

Open questions for the owner:

1. Does Kiro start workspace MCP servers in the workspace root (task 1.1)? If not, which path form?
2. The Power and the workspace both register `keen`, so in this repo the tools would appear twice.
   Install the Power only in forks?
3. `author.name` and `repository` for `plugin.json`?
4. Is `sim_upgrade` acceptable as the ninth family on the unmerged demo branch?
5. Promoting a candidate into the corpus needs a new split version, which changes every published
   number. Leave it until after submission?
