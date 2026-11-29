# sim_upgrade: candidate drafts

Drafts from the summon-ghost hook for the new family described in `packages/corpus/families/sim_upgrade.md`. They are for the owner to review. They can be wrong. Nothing here is evaluated, merged into a split, used for a lexicon or prompt, or shipped.

## Files
- `lexicon-stubs.json`: 10 proposed phrases across en, hi, ta, hinglish and tanglish. Each was checked with `propose_lexicon_phrase`; all were accepted and match 0 train turns (the family is new). No diff was applied. Every stub is `pending`.
- `locale-keys.json`: `family.sim_upgrade.label` and `.hint` in en, hi, ta. Hindi and Tamil are model drafts, pending.
- `sim_upgrade.prop.draft.ts`: Vitest `test.todo` stubs with no assertions. Not a `.test.ts` file, so it does not run.
- `replay-fixture.jsonl`: one synthetic English script, `cand-fam-sim_upgrade-01`, review `pending`. `redact_text` left every turn unchanged.
- `replay-fixture.trace.json`: the lexicon-only `analyze_transcript` result for that script.

## Owner review
- Hindi and Tamil text (stubs and locale keys) needs a fluent speaker.
- Phrase risk on benign calls: a real operator plan-change message may say "SIM", "upgrade" or "SMS". Check each phrase against benign scripts before any phrase is applied.
- Stage marks: they record the intended stages (1 at turn 0, 2 at turn 2, 3 at turn 5, 4 at turn 3, 5 at turn 6). The current lexicon reaches stage 5, risk 70, but does not detect the authority and accusation lines yet (stages 1 and 2 show as 0 in the trace), so confirm the marks by hand.

## D7 cap
Main allows at most 8 script families (D7). This branch is `demo/summon-ghost`; a ninth family belongs on a demo branch that is never merged.
