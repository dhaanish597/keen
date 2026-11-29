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
