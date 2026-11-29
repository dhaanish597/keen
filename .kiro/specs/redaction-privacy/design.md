# Design Document: redaction-privacy

## Overview

`@keen/engine` gains three pure functions: `redact`, `redactWindow` and `escapeTranscript`.
Redaction works in two stages over the original text. Stage 1 replaces typed identifiers (EMAIL,
UPI, PAN, IFSC). Stage 2 scans for digit units, groups them into runs and replaces every run of
length ≥ 6 with `[CARD]` or `[NUM]`. Characters outside replaced spans are copied unchanged, so
text without PII comes back identical (P13) and a second pass finds nothing new (P11).

A pass can expose a new identifier (`1234567ABCDE1234F` becomes `[NUM]ABCDE1234F`, where the PAN
is now a whole word), so both stages repeat until the text stops changing. This keeps P11 and
R6.4 true; R5.5 still holds because the first pass runs the stages in the stated order.
Digit words never change in the output. They only count towards a run, which is how
"one minute" stays "one minute" while "nine eight seven six five four" becomes `[NUM]`.

All word lists and limits live in `packages/engine/lexicon/redaction.json`, parsed once with zod.

## Architecture

```
packages/engine/
  lexicon/redaction.json          digit words, minDigitRun, card bounds (data only)
  src/errors.ts                   EngineConfigError (shared with scam-engine)
  src/redaction/config.ts         RedactionConfigSchema, REDACTION_CONFIG (parsed at load)
  src/redaction/units.ts          scanUnits(): digit characters and digit words with offsets
  src/redaction/runs.ts           groupRuns(), classifyRun(), luhnValid()
  src/redaction/identifiers.ts    replaceIdentifiers(): '@' scanner, PAN, IFSC
  src/redaction/redact.ts         redact(), redactWindow()
  src/redaction/escape.ts         escapeTranscript()
  src/index.ts                    re-exports the public functions
  test/redaction/oracle.ts        independent reference measure of the longest digit run
  test/redaction/arbitraries.ts   fast-check generators
  test/redaction/*.test.ts        example and property tests
```

Data flow for `redactWindow(texts)`:

```
texts ──replaceIdentifiers──▶ stage1[] ──join(" ")──▶ joined ──scanUnits──▶ units
units ──groupRuns──▶ runs ──filter(length ≥ 6)──▶ classify ──split at text boundaries──▶ texts'
```

`redact(text)` is `redactWindow([text])[0]`, so single texts and windows share one code path.

## Components and Interfaces

```ts
// src/redaction/redact.ts
export function redact(text: string): string;
export function redactWindow(texts: readonly string[]): readonly string[];

// src/redaction/escape.ts
export function escapeTranscript(text: string): string;

// src/redaction/units.ts
export interface DigitUnit {
  readonly start: number;   // offset of the first character of the unit
  readonly end: number;     // offset after the last character
  readonly digits: string;  // the ASCII digits it denotes, e.g. "98" for "ninety eight"
}
export function scanUnits(text: string, config: RedactionConfig): readonly DigitUnit[];

// src/redaction/runs.ts
export interface DigitRun {
  readonly start: number;
  readonly end: number;
  readonly units: readonly DigitUnit[];
  readonly digits: string;  // concatenation of unit digits; length is the run length
}
export type RunToken = "[NUM]" | "[CARD]";
export function groupRuns(text: string, units: readonly DigitUnit[]): readonly DigitRun[];
export function classifyRun(run: DigitRun, config: RedactionConfig): RunToken | null;
export function luhnValid(digits: string): boolean;

// src/redaction/identifiers.ts
export function replaceIdentifiers(text: string): string;

// src/errors.ts
export class EngineConfigError extends Error {
  readonly path: string;    // zod issue path, e.g. "units.hi.नौ"; never file content
}
```

Each function stays under 40 lines: `scanUnits` delegates to `readWordUnit` (digit words,
compounds) and `readDigitChars`; `replaceIdentifiers` delegates to `scanAt` (EMAIL/UPI around
each `@`) and two fixed-length regexes.

### Unit scanning

A single left-to-right pass over tokens (text between word boundaries):

1. If the token, lowercased for Latin script, is a tens word and the next token is reached over
   separator characters only and is a unit word, emit one unit covering both (`"98"`).
2. If the token is `double`/`triple` and the next token (over separators only) is a single digit
   word or a single digit character, emit one unit covering both (`"99"`, `"999"`).
3. Else if the token is a unit, teen or tens word, emit one unit.
4. Else emit one unit for each digit character inside the token (native digits map to ASCII).

### Run grouping

Units `u[i]` and `u[i+1]` join the same run when every character in `text.slice(u[i].end,
u[i+1].start)` is a separator character (the slice may be empty). A run's span is
`[first.start, last.end)`. `classifyRun` returns `[CARD]` when `13 ≤ digits.length ≤ 19` and
`luhnValid(digits)`, `[NUM]` when `digits.length ≥ 6`, else `null`.

### Identifiers

- EMAIL and UPI: for each `@`, expand left over local-part characters and right over
  `A-Za-z0-9.-`. Strip trailing dots from the right side. If the right side has ≥ 2 non-empty
  labels and the last is ≥ 2 letters, replace local@domain with `[EMAIL]`. Otherwise, if the right
  side starts with 2 to 64 letters, replace local@letters with `[UPI]`. A local part never crosses
  another `@`, so the scan is linear.
- PAN: `/(?<![A-Za-z0-9_])[A-Za-z]{5}[0-9]{4}[A-Za-z](?![A-Za-z0-9_])/g` → `[PAN]`.
- IFSC: `/(?<![A-Za-z0-9_])[A-Za-z]{4}0[A-Za-z0-9]{6}(?![A-Za-z0-9_])/g` → `[IFSC]`.

Both regexes have fixed-length bodies and no nested quantifiers.

### Window splitting

After joining with `" "`, each run span is intersected with each text's range. Inside a text,
the replaced piece runs from the first unit start to the last unit end that fall inside that
text, and is replaced by the run's token. Text outside pieces is copied unchanged.

## Data Models

`packages/engine/lexicon/redaction.json` (abridged; the full Hindi and Tamil lists stay
`review: pending` until the owner checks them):

```json
{
  "version": 1,
  "review": "pending",
  "minDigitRun": 6,
  "card": { "minDigits": 13, "maxDigits": 19 },
  "units": {
    "en": { "zero": 0, "oh": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
            "six": 6, "seven": 7, "eight": 8, "nine": 9 },
    "hi": { "shunya": 0, "ek": 1, "do": 2, "teen": 3, "char": 4, "chaar": 4, "paanch": 5,
            "chhe": 6, "saat": 7, "aath": 8, "nau": 9, "शून्य": 0, "एक": 1, "दो": 2, "तीन": 3,
            "चार": 4, "पाँच": 5, "पांच": 5, "छह": 6, "सात": 7, "आठ": 8, "नौ": 9 },
    "ta": { "poojyam": 0, "onnu": 1, "ondru": 1, "rendu": 2, "moonu": 3, "naalu": 4,
            "anju": 5, "aaru": 6, "ezhu": 7, "ettu": 8, "onbadhu": 9, "பூஜ்யம்": 0,
            "ஒன்று": 1, "இரண்டு": 2, "மூன்று": 3, "நான்கு": 4, "ஐந்து": 5, "ஆறு": 6,
            "ஏழு": 7, "எட்டு": 8, "ஒன்பது": 9 }
  },
  "teens": { "ten": "10", "eleven": "11", "nineteen": "19" },
  "tens": { "twenty": 2, "thirty": 3, "ninety": 9 },
  "multipliers": { "double": 2, "triple": 3 }
}
```

```ts
const BOUNDARY = /[\s\-–—.,()+/!?:;"\[\]।]/u;
const DigitWord = z.string().min(1).refine((w) => !BOUNDARY.test(w), "contains a boundary");
const DigitValue = z.number().int().min(0).max(9);

export const RedactionConfigSchema = z.object({
  version: z.literal(1),
  review: z.enum(["pending", "done"]),
  minDigitRun: z.literal(6),
  card: z.object({ minDigits: z.literal(13), maxDigits: z.literal(19) }),
  units: z.object({
    en: z.record(DigitWord, DigitValue),
    hi: z.record(DigitWord, DigitValue),
    ta: z.record(DigitWord, DigitValue),
  }),
  teens: z.record(DigitWord, z.string().regex(/^1[0-9]$/)),
  tens: z.record(DigitWord, z.number().int().min(2).max(9)),
  multipliers: z.record(DigitWord, z.union([z.literal(2), z.literal(3)])),
}).superRefine(noConflictingWords);   // same lowercased word, different meaning → issue
export type RedactionConfig = z.infer<typeof RedactionConfigSchema>;
```

The JSON is imported with `import raw from "../../lexicon/redaction.json" with { type: "json" }`
so it bundles into the browser and the Worker with no I/O.

## Correctness Properties

### Property P10: No long digit run survives

*For any* string `s`, `oracleMaxRun(redact(s)) < 6`; and *for any* window `w` of 1 to 6 strings,
`oracleMaxRun(redactWindow(w).join(" ")) < 6`. Inputs include ASCII, Devanagari and Tamil digits,
digit words in all three languages and mixed case, compounds, and runs split by separators or
across utterances.

**Validates: Requirements 2.1, 2.2, 3.1, 3.3, 6.4, 7.1, 7.2**

### Property P11: Redaction is idempotent

*For any* string `s`, `redact(redact(s)) === redact(s)`; *for any* window `w`,
`redactWindow(redactWindow(w))` deep-equals `redactWindow(w)`.

**Validates: Requirements 6.1, 6.3, 7.5**

### Property P12: Typed identifiers never survive

*For any* generated EMAIL, UPI ID, PAN, IFSC code or Luhn-valid card number embedded between word
boundaries in noise text, `redact` returns a text that does not contain the identifier and does
contain its typed token (`[EMAIL]`, `[UPI]`, `[PAN]`, `[IFSC]`, `[CARD]`).

**Validates: Requirements 4.1, 5.1, 5.2, 5.3, 5.4, 5.5**

### Property P13: PII-free text is unchanged

*For any* PII-free string `s` (noise words in five languages, short numbers, digit words in runs
of fewer than 6 units), `redact(s) === s`; *for any* window whose joined text is PII-free,
`redactWindow(w)` deep-equals `w`.

**Validates: Requirements 1.5, 2.3, 2.4, 2.6, 3.2, 3.5, 6.2**

### Property P16: Escaped transcript text has no tag characters

*For any* string `s`, `escapeTranscript(s)` contains no `<` and no `>`, and
`unescape(escapeTranscript(s)) === s` where `unescape` reverses the three entities in reverse
order (so nothing else changed).

**Validates: Requirements 8.2, 8.3**

### Property P24: Windows without a spanning run match per-text redaction

*For any* window in which the first and last token of every text is a noise word (not a digit
word and containing no digit character),
`redactWindow(w)` deep-equals `w.map(redact)`.

**Validates: Requirements 7.3, 7.4**

## Error Handling

- **Bad data file.** `config.ts` calls `RedactionConfigSchema.safeParse(raw)` at module load. On
  failure it throws `EngineConfigError` with the first issue path. The message names the path,
  never a value. The bundled file is tested in CI, so this cannot reach users unnoticed.
- **Any string input.** `redact`, `redactWindow` and `escapeTranscript` are total over strings and
  never throw. Non-string input is a compile-time error; runtime boundaries (HTTP, WebSocket)
  parse with zod before calling.
- **No logging.** The module imports nothing that logs. A test asserts that `src/redaction/**`
  contains no `console.` call.

## Testing Strategy

Vitest 4 with fast-check 4 through `@fast-check/vitest` (`test.prop`), at least 100 runs per
property (P10 and P12 use 300 because their generators are wide). Each test name starts with the
property ID and requirement, for example `P10 · R3.1 no run of ≥ 6 digit units survives`.

**Oracle.** `test/redaction/oracle.ts` measures the longest run without sharing code with
`src/redaction`. It rewrites the text into a symbol string, one `D` per denoted digit, `S` per
separator and `X` otherwise, then takes the longest match of `/D(?:S*D)*/` and counts its `D`s.
It applies the counting rules of the Glossary directly (a tens word before a unit word counts
2, `double`/`triple` before a digit counts 2/3), because without them it would over-count
"ninety eight" and report false failures. It reads the word lists from the same JSON file,
because the lists are data, not logic.

**Generators** (`test/redaction/arbitraries.ts`):

| Name | Produces |
|---|---|
| `digitUnit` | ASCII, Devanagari or Tamil digit; en/hi/ta digit word in random case; teen; tens; tens+unit; double/triple+unit |
| `separators` | 0 to 3 separator characters (at least 1 between word units) |
| `longRun` / `shortRun` | units totalling ≥ 6, or ≤ 5, joined by `separators` |
| `noiseWord` | English, Hinglish, Tanglish, Devanagari and Tamil words with no digit word and no `@` |
| `noiseText` | `noiseWord`s and `fc.string()` with digit characters and `@` removed |
| `email`, `upi`, `pan`, `ifsc` | valid identifiers, mixed case, digit-only UPI local parts |
| `card` | 13 to 19 digits with a computed Luhn check digit, grouped or spoken |
| `piiFreeText` | `noiseText` interleaved with `shortRun`s, each separated by a noise word |
| `splitWindow` | 2 to 6 texts with a long run cut at a random point across the boundary |
| `tagAttack` | `</transcript>` variants: case, inner spaces, entities, nested, inside noise |

The generators never narrow to dodge a failure. `piiFreeText` is built from the P13 domain
(Requirement 6.2) and asserts its own output with the oracle, so a broken generator fails loudly
instead of skipping cases.

**Example tests** pin the criteria that name exact strings: every phrase in 3.5 is unchanged;
every input in 3.6 is replaced; `4111 1111 1111 1111` → `[CARD]`; a 16-digit non-Luhn run →
`[NUM]`; `ramesh.k@example.com` → `[EMAIL]`; `ramesh@okbank` → `[UPI]`; `abcde1234f` → `[PAN]`;
`ABCD0123456` → `[IFSC]`; `"I am at nine eight seven"` + `"six five four"` → both pieces `[NUM]`;
the adversarial 100,000-character inputs of 1.4 finish inside the timeout.

**Purity test.** A source scan of `packages/engine/src/redaction/` fails on `Date.now`,
`Math.random`, `fetch`, `console.` or any `node:` import.

## Proposed decisions (for docs/DECISIONS.md)

- **Keep the original text outside replaced spans.** Rejected: normalising native digits and
  digit words in the output. That changes what the guardian reads and breaks P13.
- **Digit words count only inside runs of ≥ 6 units.** Rejected: converting every digit word to a
  digit ("1 minute"), which rewrites ordinary speech; and ignoring digit words, which leaks
  dictated numbers.
- **Wide run separators (`- – — . , ( ) + /` and whitespace).** Rejected: spaces and hyphens only,
  which lets `(12345) 67890` and `+91 …` split into short runs. Cost: dates such as `12/05/2026`
  and amounts such as `1,50,000` also become `[NUM]`.
- **Window-level redaction.** Rejected: per-utterance only, which leaks a number dictated across a
  pause.
- **Escape every `& < >`.** Rejected: replacing only `</transcript>`, which misses spacing, case
  and entity variants.
- **Hand-written `@` scanner.** Rejected: one email regex, whose overlapping quantifiers can
  backtrack badly on long input.
