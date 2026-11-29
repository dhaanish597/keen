---
inclusion: auto
name: pbt-honesty
description: Rules for writing property-based tests with fast-check and for handling their failures honestly. Use when writing, running, reviewing or fixing property tests, Kiro Correctness properties, or a failing counterexample.
---

# Property-based testing, honestly

Property tests are the evidence that Keen's warning logic and privacy rules hold for every
input, not just the examples we thought of. A property that was weakened to pass proves nothing.

## Writing properties
- Each property names the requirement it checks (`P03 · R2.4`) in its test name.
- Use fast-check through `@fast-check/vitest` (`test.prop`) or `fc.assert`. Keep the default 100
  runs or more.
- Generators must reach the hard cases: Devanagari and Tamil digits, digits split by spaces or
  hyphens, code-mixed Hinglish and Tanglish, empty and very long windows, signals in any order,
  duplicate signals.
- Assert the real invariant. No hollow assertions (`expect(true)`), no `try/catch` that swallows
  a failure, no assertions that only re-run the implementation.
- Do not narrow a generator to avoid an input that fails. Narrow it only when the spec itself
  excludes that input, and cite the requirement.

## When a property fails
1. Do not change the property, the generator or the requirement to make it pass.
2. Record the shrunk counterexample and the seed exactly as fast-check printed them.
3. Decide with the owner which one is wrong: the code, the test or the spec. Say which
   requirement the counterexample violates.
4. Fix that one. If the spec changes, change the requirement first and say so.
5. Add the counterexample as a fixed regression example next to the property.
6. Log it in docs/KIRO_LOG.md: property ID, counterexample, seed, the decision and the fix.

Never invent a counterexample for the write-up. If no property ever failed, say so.

## Catalogue
| ID | Property |
|---|---|
| P01 | Risk is an integer in [0, 100] for any signal set |
| P02 | Adding any scam signal never lowers risk |
| P03 | AUTHORITY_CLAIM with PAYMENT_DEMAND ⇒ stage 5 and risk ≥ 85, in any order and with any noise |
| P04 | Stage never goes down within a session; stage 5 is absorbing |
| P05 | Fusion is commutative |
| P06 | Fusion is idempotent |
| P07 | Every accepted signal's evidence is a substring of the redacted window |
| P08 | Windows with only LEGIT_MARKER and neutral text never reach the keen threshold |
| P09 | Equal signal sets give equal verdicts whatever the `lang` |
| P10 | No run of ≥ 6 digits survives redaction (ASCII, Devanagari, Tamil, spaced) |
| P11 | Redaction is idempotent |
| P12 | UPI IDs, emails, PAN and card numbers never survive redaction |
| P13 | Text with no PII pattern is unchanged by redaction |
| P14 | Any provider response (valid, broken JSON, wrong enum, timeout) yields a schema-valid API response |
| P15 | Unknown signal types from a model are dropped |
| P16 | Prompt builder output never contains an unescaped `</transcript>` inside the transcript block |
| P17 | N threshold crossings within 60 s produce exactly one alert per guardian |
| P18 | No guardian token validates after session end or expiry |
| P19 | The rate limiter never admits more than the limit in any window |
| P20 | Rehearsal score stays in [0, 100]; adding a safe behaviour never lowers it |
| P21 | Locale files have identical key sets |
| P22 | Each threshold event (cut-in, taar, keen) fires at most once per session |
| P23 | Fusion is associative |
| P24 | Redacting a window equals redacting each utterance when no number crosses a boundary |
| P25 | A webhook call with a wrong or missing secret is rejected |
| P26 | A pairing code works at most once |
| P27 | No caller text reaches a taar |
| P28 | An unpaired guardian never receives a taar |
| P29 | The station's possession meter never goes down within a session |
| P30 | The cut-in is spoken at most once per session |
| P31 | "Your family has been alerted" is never spoken before `guardian_notified` |
| P32 | No run of ≥ 6 digits leaves the station |
| P33 | The keen fires at most once per session |
| P34 | The keen card closes only after a hold of at least 2 s |
| P35 | Synthesized sounds stay within the level and attack limits |
| P36 | Voice recordings and the secret word never leave the station |
| P37 | The séance transcript shows only redacted text received from the room |
| P38 | Hang up now sends at most one request per 10 s |
| P39 | The séance meter never goes down |
| P40 | Séance ambient effects stay within motion limits and stop in calm mode and reduced motion |
| P41 | A guardian voice note plays at most once and is never kept (optional feature) |
| P42 | The Replay timeline plays each turn once, in order, never early |
| P43 | No caller text reaches a tombstone |
| P44 | Only owner-approved tombstones are public |
| P45 | keen-mcp tools are deterministic and keep no state between calls |
| P46 | No keen-mcp tool output contains unredacted PII |
| P47 | keen-mcp corpus tools never read heldout or all |
| P48 | `propose_lexicon_phrase` never writes and returns a valid diff |
| P49 | Any tool arguments give a result or an error, never a crash |
| P50 | Every colour pair in use meets its contrast minimum |
| P51 | The page `lang` and fallback-English marks are always correct |
| P52 | No pending string survives the production build |
| P53 | One screen-reader announcement per state change |
| P54 | The motion plan obeys calm mode and reduced motion |
| P55 | Subset fonts cover every character in the locale files |
| P56 | Every API answer has security headers and the error envelope, with no echoed content |
| P57 | The Origin rule holds for every WebSocket upgrade and state-changing request |
| P58 | Oversized bodies never reach a parser |
| P59 | No request content reaches a log |
| P60 | The /lab panel never shows NaN or "undefined" |
