# How Keen uses Kiro

This file is the Kiro write-up. The section below covers keen-mcp, the red-team agent, the Power
and the summon hook (spec: `.kiro/specs/keen-mcp/`). Other sections are added by their own specs.

## keen-mcp, the red-team agent, the Power and the summon hook

### keen-mcp
`packages/mcp` is a stdio MCP server that wraps the pure engine. It makes no network call, writes
no file and keeps no state. Six tools plus the original `keen_engine_version`:
`analyze_transcript`, `redact_text`, `list_signal_types`, `explain_stage`, `run_corpus_eval`
(train and dev only) and `propose_lexicon_phrase` (returns a diff, never writes). Resources:
`keen://signals`, `keen://lexicon`, `keen://lexicon/{type}`. Properties P45 to P49 cover it.

The workspace registers it in `.kiro/settings/mcp.json` as `node packages/mcp/src/index.ts`
with the seven tools auto-approved. Kiro starts workspace MCP servers in the workspace root, so
the relative path works. On the author's machine `node` resolves to `~/.local/bin/node` (a
standard Node 24 build that can load native addons); the registration says plain `"node"` so any
standard Node 24 on the PATH works.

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


### Power and hook
`powers/keen/` (`keen-scam-engine`, author Dhaanish, repository https://github.com/dhaanish597/keen)
packages the server and an `add-scam-family` skill. It runs the server from the checkout, so it
suits forks; this repo already registers `keen`, so install it only in forks
(`kiro-cli powers install ./powers/keen`).

`.kiro/hooks/summon-ghost.json` fires when `packages/corpus/families/<family>.md` is created and
drafts review-pending candidates under `packages/corpus/candidates/families/<family>/`. It cannot
write to `data/`, the live lexicons, locales or tests. Main keeps exactly 8 families (D7), so the
demo ninth family `sim_upgrade` lives on the branch `demo/summon-ghost`, which is never merged.
The hook fired there in a headless CLI V3 session: commit `6330f7e` on that branch holds the
drafts, and docs/KIRO_LOG.md (keen-mcp T7.2) holds the run notes.
