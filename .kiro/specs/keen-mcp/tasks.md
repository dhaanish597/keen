# Tasks: keen-mcp

Each task is test-first (write the failing test, run it, implement, run it again) and is one
commit: `feat(<scope>): T<n.m> <summary> [keen-mcp]`, where scope is `mcp`, `scripts`, `corpus`,
`kiro` or `docs`. Run `pnpm typecheck`, `pnpm test` and `pnpm check-size` before each commit.

Depends on: scam-engine (`step`, `initialState`, bundled config, `explain`), redaction-privacy
(`redact`, `redactWindow`), the corpus split and `scripts/lib/eval-metrics.mjs` (done).

**Blunt order:** 1–3 and 5.1 give a working server that Kiro uses (the core Kiro-usage evidence).
4 (red-team) and 6 (Power) are cheap once 3 exists. 7 (hook demo) is last; cut it before cutting
the red-team run. Budget: about 1.5 days for one builder.

- [x] 1. Foundations
  - [x] 1.1 Spike: SDK validation text, cwd and process start (no commit except the log)
    - Call a tool with invalid arguments through `InMemoryTransport`; record whether the SDK's
      error text echoes values. Start `node packages/mcp/src/index.ts` from Kiro with a relative
      path and record the working directory it gets. Record both in docs/KIRO_LOG.md
    - _Requirements: 1.4, 1.6, 7.1_
  - [x] 1.2 `RepoReader` with the allowlist
    - Test first with a fake `FsLike`: each allowlisted read works; `heldout`, `all`, `..`,
      `%2e%2e`, a symlink into heldout and `Data/Heldout` are refused before any fs call;
      `root: null` outside a checkout; property P47 on the reader with generated paths
    - Files: `packages/mcp/src/repo-reader.ts`, `packages/mcp/test/repo-reader.test.ts`,
      `packages/mcp/test/repo-reader.prop.test.ts`
    - _Requirements: 4.2, 4.3, 5.6_
  - [x] 1.3 Result helpers, refusals and the no-network check
    - Test first: `ok` puts data in `structuredContent` and one text block; `refuse` uses only
      `REFUSALS`; a static test scans `packages/mcp/src` for network imports and `fetch`
    - Files: `packages/mcp/src/result.ts`, `packages/mcp/test/{result,no-network}.test.ts`
    - _Requirements: 1.2, 1.3, 1.6_
  - [x] 1.4 Type declarations for the evaluator helpers
    - Test first: a typecheck-only test imports `ScriptSchema`, `simulateScript`, `scoreScript`,
      `aggregate` with types
    - Files: `scripts/lib/corpus-schema.d.mts`, `scripts/lib/eval-metrics.d.mts`,
      `packages/mcp/test/scripts-lib.test.ts`
    - _Requirements: 4.4_

- [ ] 2. Engine tools
  - [ ] 2.1 Server skeleton and `redact_text`
    - Test first: tool list includes the seven names; `redact_text` text and lines forms, token
      counts, a number split across lines caught; replace the old comment in `server.ts`
    - Files: `packages/mcp/src/server.ts`, `packages/mcp/src/tools/redact.ts`, tests
    - _Requirements: 1.1, 1.5, 3.1, 3.3_
  - [ ] 2.2 `replayLines` and `analyze_transcript`
    - Test first: line IDs and times, window of 6, `too_long`, result fields; differential test
      against `simulateScript` on every train script (reads train through `RepoReader`)
    - Files: `packages/mcp/src/replay.ts`, `packages/mcp/src/tools/analyze.ts`,
      `packages/mcp/test/replay.test.ts`, `packages/mcp/test/analyze.test.ts`
    - _Requirements: 2.1, 2.2, 2.4, 2.5, 2.6_
  - [ ] 2.3 `list_signal_types` and `explain_stage`
    - Test first: 11 types with stages from `STAGE_OF`; stage 3 fires cut-in and taar, stage 5 the
      keen; thresholds equal `weights.json`; pending languages listed from `pending.json`
    - Files: `packages/mcp/src/tools/{signals,explain-stage}.ts`, tests
    - _Requirements: 3.4, 3.5, 3.6_
  - [ ] 2.4 Resources
    - Test first: list and read the three URIs; unknown type → not found; summaries match the
      bundled config counts
    - Files: `packages/mcp/src/resources/{signals,lexicon}.ts`, test
    - _Requirements: 6.1, 6.2, 6.3_

- [ ] 3. Corpus tools
  - [ ] 3.1 `run_corpus_eval`
    - Test first: train and dev results; metrics equal `docs/eval/dev.json` at the same config
      hash; no turn text in the result (scan for every dev turn's text); invalid line reported by
      position; manifest mismatch on a tampered fixture; no write (spy)
    - Files: `packages/mcp/src/tools/corpus-eval.ts`, `packages/mcp/test/corpus-eval.test.ts`
    - _Requirements: 4.1, 4.4, 4.5, 4.6, 4.7_
  - [ ] 3.2 Line diff
    - Test first: insertions at start, middle and end, unchanged files, 400-line files; applying
      the diff reproduces the target
    - Files: `packages/mcp/src/diff.ts`, `packages/mcp/test/diff.test.ts`
    - _Requirements: 5.3_
  - [ ] 3.3 `propose_lexicon_phrase`
    - Test first: each rejection rule; accepted diff; `sources`, `version` and `review` updates;
      train impact counts; honesty note; property P48 with generated types, lists and phrases
      (Devanagari, Tamil, Hinglish, digits, duplicates) and a write spy
    - Files: `packages/mcp/src/tools/propose-phrase.ts`, tests including
      `packages/mcp/test/propose-phrase.prop.test.ts`
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.7_
  - [ ] 3.4 Whole-server properties
    - P45 (repeat and fresh-server calls), P46 (PII arbitraries into every tool, scan every result
      string and captured stderr), P47 (every tool with a recording fake fs), P49 (arbitrary JSON
      arguments, then a valid call); process smoke test spawning `src/index.ts`
    - Files: `packages/mcp/test/server.prop.test.ts`, `packages/mcp/test/process.test.ts`
    - _Requirements: 1.4, 1.6, 1.7, 1.8, 2.3, 3.2, 3.6, 6.4_
  - [ ] 3.5 Catalogue and decisions
    - Add P45–P49 to `.kiro/steering/pbt-honesty.md` (owner approves); record the design decisions
      in docs/DECISIONS.md. Commit scope `docs`
    - _Requirements: all property-backed criteria_

- [ ] 4. Red-team agent
  - [ ] 4.1 Candidates folder and validator
    - Test first on fixture folders: schema, `cand-` IDs, PII change, overlap with `data/all/` by
      hash, duplicate IDs; messages without text. Add `packages/corpus/candidates/README.md` and
      `pnpm validate-candidates` to `package.json` and `.github/workflows/ci.yml`
    - Files: `scripts/validate-candidates.mjs`, `scripts/lib/candidate-schema.mjs`,
      `scripts/test/validate-candidates.test.mjs`, `packages/corpus/candidates/README.md`
    - _Requirements: 10.6, 10.7, 10.8_
  - [ ] 4.2 Agent config, prompt and family descriptions
    - Write `packages/corpus/families/<family>.md` for the 8 families first (before task 7.1, so
      the hook does not fire on them). Then the agent JSON and prompt from the design; run
      `kiro-cli agent validate --path .kiro/agents/red-team-scammer.json` and
      `kiro-cli chat --help`, and record the confirmed flags
    - Files: `.kiro/agents/red-team-scammer.json`, `.kiro/agents/prompts/red-team-scammer.md`,
      `packages/corpus/families/*.md`
    - _Requirements: 8.1, 8.2, 8.3, 8.4_
  - [ ] 4.3 Headless run and docs (owner runs)
    - Document the command in docs/KIRO.md; run one round; check that a write outside the allowed
      paths is denied (ask the agent to write `docs/x.md` once and record the denial); owner
      reviews and commits the report and candidates
    - Files: `docs/KIRO.md`, `.kiro/reports/red-team-<date>.md`,
      `packages/corpus/candidates/red-team/<date>.jsonl`
    - _Requirements: 8.5, 8.6_

- [ ] 5. Workspace registration
  - [ ] 5.1 Register `keen` in `.kiro/settings/mcp.json`
    - Add the entry from the design without touching the other servers or the owner's
      uncommitted edit (check `git diff` first and ask if the file is dirty). Make one call from a
      Kiro chat and log it
    - Files: `.kiro/settings/mcp.json`, `docs/KIRO_LOG.md`
    - _Requirements: 7.1, 7.2, 7.3_

- [ ] 6. Kiro Power
  - [ ] 6.1 `powers/keen/`
    - Test first: a script test parses `plugin.json` (required fields, `$schema`, name) and
      `mcp.json` (no `env`, no key-like values). Write the SKILL.md. Install with
      `kiro-cli powers install ./powers/keen`; screenshot keyword activation in the IDE; log both
    - Files: `powers/keen/{plugin.json,mcp.json}`, `powers/keen/skills/add-scam-family/SKILL.md`,
      `scripts/test/power.test.mjs`
    - _Requirements: 9.1, 9.2, 9.3, 9.4_

- [ ] 7. Summon a new ghost
  - [ ] 7.1 Hook file
    - Write `.kiro/hooks/summon-ghost.json` with the prompt from the design, after 4.2 has
      committed the 8 family descriptions
    - Files: `.kiro/hooks/summon-ghost.json`
    - _Requirements: 10.1, 10.2, 10.3, 10.4_
  - [ ] 7.2 Demo on `demo/summon-ghost` (owner)
    - On the branch, create `packages/corpus/families/sim_upgrade.md`; confirm the hook fired in
      the IDE and in a CLI V3 session; run `pnpm validate-candidates` on the output; push the
      branch, never merge; link the commit in docs/KIRO.md on main
    - _Requirements: 10.5_

- [ ] 8. Checkpoint
  - `pnpm typecheck`, `pnpm test`, `pnpm check-size`, `pnpm validate-candidates`,
    `pnpm secret-scan` pass; coverage ≥ 80% for `packages/mcp/src`.
