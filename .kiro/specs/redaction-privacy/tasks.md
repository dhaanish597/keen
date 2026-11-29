# Implementation Plan

Each sub-task is one commit, written test first (RED, then GREEN). Commit messages follow
`feat(engine): T<n.m> <summary> [redaction-privacy]`, or `test(engine): …` for property-only
tasks. Run `pnpm --filter @keen/engine test`, `pnpm typecheck` and `pnpm check-size` before each
commit. This spec comes before scam-engine, which depends on `redact`.

- [x] 1. Redaction data and its schema
  - [x] 1.1 Config error type and redaction schema
    - Test first: `packages/engine/test/redaction/config.test.ts` (a valid sample parses; empty
      word, word with a separator, conflicting values, `minDigitRun: 5`, `maxDigits: 20` each fail
      with `EngineConfigError` naming the path and not the value)
    - Implement: `packages/engine/src/errors.ts`, `packages/engine/src/redaction/config.ts`
    - _Requirements: 3.4, 4.3, 9.1, 9.2, 9.3_
  - [x] 1.2 Bundled digit-word lists
    - Test first: extend `config.test.ts` so the bundled file parses and contains every word that
      2.2 requires
    - Add: `packages/engine/lexicon/redaction.json` with `"review": "pending"`; the owner reviews
      the Hindi and Tamil lists before the demo build
    - _Requirements: 2.2, 9.1_

- [x] 2. Digit units and runs
  - [x] 2.1 Unit scanner
    - Test first: `packages/engine/test/redaction/units.test.ts` (native digits; case-insensitive
      Latin words; "someone", "dono" and "nine's" give no unit; "ninety eight" is one unit "98";
      "double nine" is "99"; "double" alone and "hundred" give no unit)
    - Implement: `packages/engine/src/redaction/units.ts`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_
  - [x] 2.2 Run grouping, Luhn and classification
    - Test first: `packages/engine/test/redaction/runs.test.ts` (separators join units, `!` and
      letters break them; length 5 → null, 6 → `[NUM]`; Luhn-valid 16 digits → `[CARD]`;
      non-Luhn 16 digits → `[NUM]`)
    - Implement: `packages/engine/src/redaction/runs.ts`
    - _Requirements: 3.1, 3.2, 3.3, 4.1, 4.2_
  - [x] 2.3 Test oracle and generators
    - Add: `packages/engine/test/redaction/oracle.ts`, `packages/engine/test/redaction/arbitraries.ts`
      (all generators in the design table)
    - Test first: `packages/engine/test/redaction/oracle.test.ts` pins the oracle on the 3.5 and
      3.6 strings and on "ninety eight ninety eight seven" (length 5)
    - _Requirements: 3.1, 3.5, 3.6_

- [x] 3. Typed identifiers
  - [x] 3.1 EMAIL and UPI scanner, PAN and IFSC patterns
    - Test first: `packages/engine/test/redaction/identifiers.test.ts` (`ramesh.k@example.com`,
      `ramesh@okbank`, `a@bank.x` → `[UPI].x`, digit-only UPI local part, `abcde1234f`,
      `ABCD0123456`, `xabcde1234f` unchanged, trailing sentence dot after an email)
    - Implement: `packages/engine/src/redaction/identifiers.ts`
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

- [x] 4. `redact()`
  - [x] 4.1 Compose the stages and export
    - Test first: `packages/engine/test/redaction/redact.test.ts` (every 3.5 string unchanged;
      every 3.6 string replaced; IFSC wins over `[NUM]`; existing typed tokens untouched;
      characters outside spans byte-identical, including non-NFC input)
    - Implement: `packages/engine/src/redaction/redact.ts`; export `redact` from
      `packages/engine/src/index.ts`
    - _Requirements: 1.1, 1.5, 3.5, 3.6, 5.5, 6.3_
  - [x] 4.2 Property P10 (single texts): no run of ≥ 6 digit units survives
    - `packages/engine/test/redaction/p10-digit-runs.test.ts`, test name `P10 · R3.1 …`, 300 runs
    - _Requirements: 2.1, 2.2, 3.1, 3.3, 6.4_
  - [x] 4.3 Property P12: EMAIL, UPI, PAN, IFSC and card numbers never survive
    - `packages/engine/test/redaction/p12-identifiers.test.ts`, test name `P12 · R5.1–5.4, R4.1 …`,
      300 runs
    - _Requirements: 4.1, 5.1, 5.2, 5.3, 5.4, 5.5_
  - [x] 4.4 Property P11 (single texts): redaction is idempotent
    - `packages/engine/test/redaction/p11-idempotent.test.ts`, test name `P11 · R6.1 …`, inputs
      from `noiseText`, `longRun`, identifier and card generators
    - _Requirements: 6.1, 6.3_
  - [x] 4.5 Property P13: PII-free text is unchanged
    - `packages/engine/test/redaction/p13-unchanged.test.ts`, test name `P13 · R6.2 …`
    - _Requirements: 1.5, 2.3, 2.4, 2.6, 3.2, 6.2_

- [ ] 5. `redactWindow()`
  - [x] 5.1 Joined measurement and per-text splitting
    - Test first: `packages/engine/test/redaction/window.test.ts` (a run split across two and
      three texts; output length equals input length; empty texts kept)
    - Implement: extend `packages/engine/src/redaction/redact.ts` (move splitting into
      `packages/engine/src/redaction/window.ts` if the file nears 300 lines); export
      `redactWindow`
    - _Requirements: 1.1, 7.1, 7.2, 7.3_
  - [ ] 5.2 Window properties: P10 (windows), P11 (windows) and P24
    - Add window cases to the P10 and P11 test files; add
      `packages/engine/test/redaction/p24-window-consistency.test.ts`, test name `P24 · R7.4 …`
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_

- [ ] 6. `escapeTranscript()`
  - [ ] 6.1 Escaper
    - Test first: `packages/engine/test/redaction/escape.test.ts` (`</transcript>`,
      `</TRANSCRIPT >`, `&lt;/transcript&gt;`, text without `& < >` unchanged)
    - Implement: `packages/engine/src/redaction/escape.ts`; export from `src/index.ts`
    - _Requirements: 8.1, 8.2, 8.4_
  - [ ] 6.2 Property P16: escaped text contains no `<` or `>` and round-trips
    - `packages/engine/test/redaction/p16-escape.test.ts`, test name `P16 · R8.3 …`
    - _Requirements: 8.2, 8.3_

- [ ] 7. Guards and documentation
  - [ ] 7.1 Robustness and purity
    - Test first: `packages/engine/test/redaction/robustness.test.ts` (100,000-character inputs:
      digit run, `@` chain, repeated "nine "; lone surrogates; empty string) and
      `packages/engine/test/redaction/purity.test.ts` (no `Date.now`, `Math.random`, `fetch`,
      `console.` or `node:` import under `src/redaction/`)
    - Fix any pattern that fails; no implementation change is expected
    - _Requirements: 1.2, 1.3, 1.4, 1.6_
  - [ ] 7.2 State the known limits
    - Add a "What redaction does not catch" section to `docs/PRIVACY.md` (create it if it does
      not exist) listing the out-of-scope items of the requirements document
    - _Requirements: 2.5_
  - [ ] 7.3 Record decisions
    - Append the proposed decisions from `design.md` to `docs/DECISIONS.md` as the next D-numbers
    - Commit as `docs: T7.3 redaction decisions [redaction-privacy]`
    - _Requirements: 2.6, 3.4, 7.1, 8.2_

Requirement 10.1 and 10.2 are implemented and tested in the live-station, ai-signal-layer and
guardian-switchboard specs; 10.3 is implemented in scam-engine task 10.1.
