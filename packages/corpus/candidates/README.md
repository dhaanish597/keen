# Candidates

Drafts written by the red-team agent (`.kiro/agents/red-team-scammer.json`) and by the summon
hook (`.kiro/hooks/summon-ghost.json`). Everything here is synthetic and waits for the owner's
review.

## What lives here
| Path | Written by | Holds |
|---|---|---|
| `red-team/<date>.jsonl` | red-team-scammer | Adversarial scripts, one per line, in `../SCHEMA.md` form |
| `families/<family>/` | the summon hook | Lexicon stubs, locale keys, a property stub, a Replay fixture, a README |

## Rules
- Candidates are never part of the split. `scripts/eval.mjs`, `scripts/split-corpus.mjs` and
  `scripts/lib/corpus-io.mjs` never read this folder, and a test checks that. Candidates are never
  evaluated and never used for lexicons, prompts or few-shot examples.
- Every script has `id` `cand-rt-<slug>` or `cand-fam-<slug>`, `review: "pending"` and a
  `candidate` block:
  `{ "source": "red-team" | "summon-hook", "date": "YYYY-MM-DD", "targets": SignalType[], "expectedStage": 0..5, "evasion"?: string }`.
- `family` may be a ninth family here (for example `sim_upgrade`). It never becomes one on `main`
  (D7).
- `pnpm validate-candidates` (also in CI) checks each line against `CandidateScriptSchema`, the
  corpus rules of SCHEMA.md, redaction (no turn may change under `redact`), repeated ids, and
  overlap with `data/all/` by normalised turn hash. A turn counts as overlapping only when it has
  at least 5 words, so "okay thanks" never fails. Messages give file, line and rule, never text.
- Promoting a candidate into the corpus needs a new split version, which changes every published
  number. That waits until after submission (D52). A lexicon phrase is promoted only through a
  reviewed `propose_lexicon_phrase` diff and a docs/DECISIONS.md entry.
