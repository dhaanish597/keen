---
name: add-scam-family
description: Add a new scam call family to a Keen checkout or fork, from a short description to reviewed lexicon phrases, using the keen-mcp tools. Use when the user talks about a new scam script, a new family, red-team misses or lexicon phrases for Keen.
---
# Add a scam family to Keen

Run this inside a Keen checkout or a fork. The `keen` MCP server (`analyze_transcript`,
`redact_text`, `list_signal_types`, `explain_stage`, `run_corpus_eval`, `propose_lexicon_phrase`)
starts from the checkout, so the corpus tools need the repository. This repo already registers
`keen` in `.kiro/settings/mcp.json`; install this Power only in forks, or the tools appear twice.

## Steps
1. **Describe the family.** Write `packages/corpus/families/<family>.md`: a short plain
   description of how the call goes, its stages (authority, accusation, isolation, pressure,
   extraction) and one benign look-alike. Use generic descriptors ("Cyber Crime Branch", "your
   bank"), never a real agency, person, number or UPI ID. All scripts are synthetic.
2. **Let the hook draft candidates.** Creating that file fires `.kiro/hooks/summon-ghost.json`.
   It writes only under `packages/corpus/candidates/families/<family>/`: lexicon stubs checked
   with `propose_lexicon_phrase`, locale keys (Hindi and Tamil marked pending), a property stub
   with `test.todo`, a Replay fixture with its `analyze_transcript` trace, and a README.
3. **Review with the owner.** Nothing in `candidates/` is evaluated or shipped. Run
   `pnpm validate-candidates`. Hindi and Tamil text stays pending until a fluent speaker reads it.
4. **Promote only through reviewed diffs.** A lexicon phrase goes in by applying a
   `propose_lexicon_phrase` diff the owner approved, plus an entry in `docs/DECISIONS.md`. The tool
   measures train only. The lexicon froze before the first dev run (D41), so a phrase added now
   means later dev numbers are no longer a clean check; say so in the entry.

## Limits you must keep
- **Main holds 8 families (D7).** A ninth family is never merged to `main`. Show it on a branch
  such as `demo/summon-ghost`, which is pushed and never merged. On `main` with 8 families the
  hook writes only a README that says the cap is reached.
- **The split is frozen.** Never edit `packages/corpus/data/`, and never read `data/heldout/` or
  `data/all/`. Candidates cannot enter the split: promoting one needs a new split version, which
  changes every published number, so it waits until after submission.
- **Keen warns, it never claims certainty.** Any copy you draft is calm, plain and never
  blaming, with at most three short lines and one action.
