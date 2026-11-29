## 2026-11-29 redaction-privacy T4.1
Found by review while writing `redact.test.ts`, before any property ran. Not a fast-check
counterexample, and no seed applies.
- Input: `1234567ABCDE1234F`
- First pass output: `[NUM]ABCDE1234F`. The digit stage removed the `7` that made `ABCDE1234F`
  part of a longer word, so the PAN is now a whole ASCII word and matches the PAN pattern.
- Violates R6.1 (`redact(redact(s)) === redact(s)`; the second pass gave `[NUM][PAN]`) and R6.4
  (the output contained a PII pattern).
- Decision: the design was wrong, the requirements were right. `redact` now repeats the two
  stages until the text stops changing (at most 8 passes; the real chain is 2 passes). R5.5 still
  holds on the first pass. design.md notes the change. The example is pinned in `redact.test.ts`
  as "R6.4 leaves no PAN behind a replaced number".

## 2026-11-29 redaction-privacy T4.4
Mutation check, not a failure of the committed code. To see whether P11 could catch the T4.1
defect, `MAX_PASSES` was set to 1 for one run. fast-check reported:
- Property: `P11 · R6.1, R6.4 holds when spans touch with no separator`
- Seed: `1639300449`
- Shrunk counterexample: `[".@0.aa0000000000000"]`
- Requirement: R6.1 (idempotence) and R6.4 (no PII pattern left). The one-pass output
  `.@0.aa[CARD]` still holds `@0.aa`, which a second pass turns into `[EMAIL]`.
- Decision: no change to the property or generator. The fixpoint loop from T4.1 already handles
  it; `redact(".@0.aa0000000000000")` is `[EMAIL][CARD]`. The case is pinned as a regression
  example in `p11-idempotent.test.ts`, and `MAX_PASSES` is back at 8.
With the committed code, no property has failed.
