# Requirements Document

## Introduction

Keen sends caller speech to the séance, to Groq and to Workers AI. Before any of that, the text
must lose the things a scammer asks for or dictates: phone and account numbers, OTPs, card
numbers, UPI IDs, emails, PAN and IFSC codes. This spec defines one pure redaction function in
`@keen/engine` that the browser runs before text leaves the device and the Worker runs again on
every input, plus a helper that escapes caller text before it goes inside `<transcript>` tags in
a model prompt.

Redaction must be strict about numbers and leave ordinary speech alone. "One minute", "ek baar"
and "do din" are speech, not PII. The rule that separates them is a run of at least six digit
units (Requirement 3).

## Glossary

- **Redactor**: the functions `redact(text)` and `redactWindow(texts)` exported by `@keen/engine`.
- **Escaper**: the function `escapeTranscript(text)` exported by `@keen/engine`.
- **Separator character**: any Unicode whitespace character, or one of `- – — . , ( ) + /`.
- **Digit character**: an ASCII digit `0-9`, a Devanagari digit `०-९` or a Tamil digit `௦-௯`.
- **Word boundary**: a separator character, one of `! ? : ; " [ ] ।`, or the start or end of
  the text.
- **Token**: a maximal sequence of characters between word boundaries.
- **Digit word**: a token that appears in the digit-word lists of
  `packages/engine/lexicon/redaction.json`. Latin-script words match case-insensitively;
  Devanagari and Tamil words match exactly.
- **Digit unit**: one digit character, or one digit word. A digit word counts as the number of
  digits it denotes: a single digit word ("nine", "nau", "onbadhu", "नौ", "ஒன்பது") counts 1; an
  English teen or tens word ("fifteen", "ninety") counts 2; an English tens word followed by a
  unit word ("ninety eight") counts 2 together; "double" or "triple" followed by a single digit
  word counts 2 or 3. The digits a unit *denotes* are its value written out ("ninety eight" → 98,
  "double nine" → 99, "fifteen" → 15).
- **Digit run**: a maximal sequence of digit units in which consecutive units are adjacent or
  separated only by separator characters.
- **Run length**: the sum of the counts of the units in a digit run.
- **Typed token**: one of `[NUM]`, `[CARD]`, `[UPI]`, `[EMAIL]`, `[PAN]`, `[IFSC]`.
- **PII pattern**: a digit run of length ≥ 6, or a match of the EMAIL, UPI, PAN or IFSC pattern in
  Requirement 5.
- **PII-free text**: text that contains no PII pattern.
- **Window**: the ordered list of utterance texts sent together for analysis (at most six).

### Requirement 1: One shared, pure redaction function

**User Story:** As the owner, I want one redaction function used by the browser, the Worker,
keen-mcp and the tests, so that every place applies exactly the same rules.

#### Acceptance Criteria

1. THE Redactor SHALL be exported from `@keen/engine` as `redact(text: string): string` and
   `redactWindow(texts: readonly string[]): readonly string[]`.
2. THE Redactor SHALL perform no I/O, read no clock, use no randomness and keep no state between
   calls.
3. WHEN given any JavaScript string, including empty strings, lone surrogates and strings of
   100,000 characters, THE Redactor SHALL return a string without throwing.
4. THE Redactor SHALL use no regular expression with nested or overlapping quantifiers, and
   WHEN given an adversarial input of 100,000 characters (long digit runs, long `@` chains,
   repeated digit words) it SHALL return within the default 5 s Vitest timeout.
5. THE Redactor SHALL copy every character outside a replaced span to the output unchanged and in
   order, with no Unicode normalisation, case change or whitespace change.
6. THE Redactor SHALL never log, and SHALL never include input text in any error it raises.

### Requirement 2: Digit units

**User Story:** As a frightened user dictating a number in Hindi, Tamil or English, I want the
number caught however it is written or spoken, so that it never reaches a model or the séance.

#### Acceptance Criteria

1. THE Redactor SHALL treat ASCII, Devanagari and Tamil digit characters as digit units.
2. THE Redactor SHALL treat as digit words only the entries listed in
   `lexicon/redaction.json`, which contains at least: English zero to nine plus "oh", ten to
   nineteen, twenty to ninety, "double" and "triple"; Hindi zero to nine in Devanagari and
   romanised spellings; Tamil zero to nine in Tamil script and romanised spellings.
3. WHEN a digit word appears only inside a longer token ("someone", "often", "dono", "nine's"),
   THE Redactor SHALL NOT treat that token as a digit unit.
4. WHERE "double" or "triple" is not followed by a single digit word or digit character, THE
   Redactor SHALL NOT treat it as a digit unit.
5. THE Redactor SHALL NOT treat Hindi or Tamil tens words, "hundred", "thousand", "lakh",
   "crore" or the Tamil numeral signs ௰ ௱ ௲ as digit units; each of them ends a digit run.
6. THE Redactor SHALL use digit units only to measure runs, and SHALL NOT rewrite a digit word or
   a native digit into another form in its output.

### Requirement 3: Digit runs become [NUM]

**User Story:** As a user, I want any long number replaced by a token while short numbers in
normal speech stay readable, so that "2 hours" and "one minute" still make sense to the engine.

#### Acceptance Criteria

1. WHEN a digit run has run length ≥ 6, THE Redactor SHALL replace the span from the first
   character of its first unit to the last character of its last unit with one typed token.
2. WHEN a digit run has run length < 6, THE Redactor SHALL leave it unchanged.
3. THE Redactor SHALL count units of different kinds together, so a run that mixes ASCII digits,
   native digits and digit words in any language is measured as one run.
4. THE Redactor SHALL take `6` from `minDigitRun` in `lexicon/redaction.json`, and the schema for
   that file SHALL accept only the value 6.
5. WHEN given "one minute", "ek baar", "do din mein", "rendu naal", "2 hours", "fifty thousand
   rupees" or "twenty twenty six", THE Redactor SHALL return the input unchanged.
6. WHEN given "nine eight seven six five four", "double nine eight seven six five", "९८७६५४",
   "௯௮௭௬௫௪", "12345 67890" or "12-34-56", THE Redactor SHALL return a text in which that run is
   replaced by one typed token.

### Requirement 4: Card numbers become [CARD]

**User Story:** As a user, I want a card number marked as a card, so that the engine can tell a
card request from a phone number without seeing either.

#### Acceptance Criteria

1. WHEN a digit run has length 13 to 19 and the digits it denotes, read in order, pass the Luhn
   check, THE Redactor SHALL replace it with `[CARD]`.
2. WHEN a digit run of length ≥ 6 is not a card under 4.1, THE Redactor SHALL replace it with
   `[NUM]`.
3. THE Redactor SHALL take the bounds 13 and 19 from `lexicon/redaction.json`.

### Requirement 5: Typed identifiers

**User Story:** As a user, I want UPI IDs, emails, PAN and IFSC codes removed, so that a
scammer's "safe account" details and my own never leave the device.

#### Acceptance Criteria

1. THE Redactor SHALL replace an EMAIL, defined as a local part of one or more
   `A-Z a-z 0-9 . _ % + -`, then `@`, then one or more dot-separated labels of `A-Z a-z 0-9 -`
   ending in a dot and at least two letters, with `[EMAIL]`.
2. THE Redactor SHALL replace a UPI ID, defined as a local part of one or more
   `A-Z a-z 0-9 . _ -`, then `@`, then a handle of 2 to 64 ASCII letters, with `[UPI]`.
3. THE Redactor SHALL replace a PAN, defined case-insensitively as 5 letters, 4 ASCII digits and
   1 letter forming a whole ASCII word, with `[PAN]`.
4. THE Redactor SHALL replace an IFSC code, defined case-insensitively as 4 letters, the digit
   `0` and 6 letters or ASCII digits forming a whole ASCII word, with `[IFSC]`.
5. THE Redactor SHALL apply the EMAIL, UPI, PAN and IFSC patterns, in that order, before digit
   runs are measured, so that an IFSC or a digit-only UPI local part becomes one typed token.

### Requirement 6: Idempotent and stable

**User Story:** As the owner, I want redaction to be safe to apply twice and to leave clean text
alone, so that the browser and the Worker can both run it without the text drifting.

#### Acceptance Criteria

1. THE Redactor SHALL satisfy `redact(redact(s)) === redact(s)` for every string `s`.
2. WHEN the input is PII-free text, THE Redactor SHALL return it unchanged.
3. THE Redactor SHALL leave typed tokens already present in the input unchanged.
4. WHEN given any string, THE Redactor SHALL return text that contains no PII pattern.

### Requirement 7: Numbers split across utterances

**User Story:** As a user who dictates a number with a pause, I want the two halves caught
together, so that a pause in speech does not leak the number to a model.

#### Acceptance Criteria

1. THE Redactor SHALL measure digit runs in `redactWindow` as if the texts were joined with one
   space between consecutive texts.
2. WHEN a digit run of length ≥ 6 spans the boundary between texts, THE Redactor SHALL replace
   the part of the run inside each text with one typed token in that text.
3. THE Redactor SHALL return the same number of texts, in the same order, as it was given.
4. WHEN no digit run spans a boundary, THE Redactor SHALL return `texts.map(redact)`.
5. THE Redactor SHALL satisfy `redactWindow(redactWindow(w))` equal to `redactWindow(w)` for every
   window `w`.

### Requirement 8: Escaping caller text for prompts

**User Story:** As the owner, I want caller text that says `</transcript>` to stay data, so that
a scammer cannot close the transcript block and give the model instructions.

#### Acceptance Criteria

1. THE Escaper SHALL be exported from `@keen/engine` as `escapeTranscript(text: string): string`.
2. THE Escaper SHALL replace `&` with `&amp;`, `<` with `&lt;` and `>` with `&gt;`, in that order,
   and change nothing else.
3. WHEN given any string, THE Escaper SHALL return a string that contains no `<` and no `>`
   character, and therefore no closing `transcript` tag in any case or spacing.
4. THE Escaper SHALL expect already-redacted text and SHALL NOT redact.

### Requirement 9: Redaction data is validated

**User Story:** As the owner, I want the digit-word lists and limits checked by a schema, so that
a typo in the data file fails CI instead of silently leaking numbers.

#### Acceptance Criteria

1. THE Redactor SHALL read digit words, `minDigitRun` and the card length bounds only from
   `lexicon/redaction.json`, parsed with a zod schema when the module loads.
2. IF the file fails the schema, THEN THE Redactor SHALL throw an `EngineConfigError` naming the
   failing field path, and the engine test suite SHALL fail.
3. THE schema SHALL reject digit words that are empty, contain a separator character, or appear
   in two places with different values.

### Requirement 10: Where redaction runs

**User Story:** As a guardian or a user, I want every path out of the station and every path into
a model to pass through redaction, so that no route forgets it.

#### Acceptance Criteria

1. WHEN the station sends utterance text over HTTP or WebSocket, THE station SHALL send only text
   returned by the Redactor (implemented in the live-station spec).
2. WHEN the Worker receives an analyze window or a WebSocket `utterance` message, THE Worker SHALL
   apply `redactWindow` or `redact` before storing, forwarding or prompting (implemented in the
   ai-signal-layer and guardian-switchboard specs).
3. THE scam-engine `step` reducer SHALL apply `redactWindow` to its input window before matching.

## Out of scope (known limits, to be stated in docs/PRIVACY.md)

Spoken email and UPI forms ("ramesh at the rate okbank"), letters spelled out one by one ("A B C
D E"), filler words inside a dictated number ("nine eight uh seven"), Hindi and Tamil tens
words, and personal names and addresses are not redacted by this spec.

## Analysis notes

Changes made in the Analyze Requirements pass:

- **Ambiguity, digit-word boundaries.** The draft bounded tokens by separator characters only, so
  "nine!" or "नौ।" (Devanagari danda) were not digit words and could split a run. Added
  *Word boundary* and *Token* to the Glossary; word boundaries are wider than run separators.
- **Undefined term, card digits.** 4.1 said "single-digit units", which left tens words and
  "double nine" undefined for the Luhn check. Added *denotes* to the Glossary and used it in 4.1.
- **Untestable criterion.** 1.4 said "linear time". It now names an adversarial 100,000-character
  input that must finish inside the Vitest timeout, plus a code rule a reviewer can check.
- **Leak found.** The draft UPI rule excluded handles followed by a dot and a letter. With EMAIL
  applied first, that exclusion let `a@bank.x` pass both patterns. Removed it (5.2).
- **Ambiguity.** 5.1 and 5.2 now say the local part has at least one character.
- **Not EARS.** 6.4 had the output as its subject; it now reads "THE Redactor SHALL return…".
- **Gap with scam-engine.** Added 10.3: `step` re-redacts its window, so P07 (evidence is a
  substring of the redacted window) holds even if a caller of the engine forgets to redact. The
  scam-engine corpus validator and lexicon loader reuse `redact` as their "no PII" check, so both
  specs share one definition of a PII pattern.
- **Gap with ai-signal-layer.** P16 is catalogued under ai-signal-layer (prompt builder). This spec
  proves the property for `escapeTranscript`; the prompt-builder property reuses the helper.
  Grounding (scam-engine Requirement 6) compares model evidence with the unescaped redacted text,
  so evidence that quotes `&lt;` is dropped, which is the safe failure.
- **Decision pinned.** Digit words count only inside runs of ≥ 6 units and are never rewritten
  in the output (2.6, 3.2). This is what makes P13 hold for "one minute", "ek baar" and "do din".
