---
inclusion: fileMatch
fileMatchPattern: ["packages/engine/**", "packages/corpus/**"]
---

# Engine and corpus rules

`@keen/engine` is pure TypeScript with no I/O. The same code runs in the browser, the Worker,
keen-mcp and the tests, so it must stay pure.

## Signals (closed enum; drop anything else)
`AUTHORITY_CLAIM`, `ACCUSATION`, `ISOLATION_DEMAND`, `URGENCY_THREAT`, `VERIFICATION_PRETEXT`,
`CREDENTIAL_REQUEST`, `REMOTE_ACCESS`, `PAYMENT_DEMAND`, `PROMISE_OF_GAIN`, `EMOTIONAL_LEVER`,
`LEGIT_MARKER`.

Each signal is `{ type, confidence (0..1), source: "lexicon" | "llm", evidence, utteranceId }`,
defined once as a zod schema and inferred as a type.

## Stages
| Stage | Name | Raised by |
|---|---|---|
| 1 | Authority | AUTHORITY_CLAIM, EMOTIONAL_LEVER, PROMISE_OF_GAIN |
| 2 | Accusation | ACCUSATION, VERIFICATION_PRETEXT |
| 3 | Isolation | ISOLATION_DEMAND |
| 4 | Pressure | URGENCY_THREAT |
| 5 | Extraction | CREDENTIAL_REQUEST, REMOTE_ACCESS, PAYMENT_DEMAND |

## Rules (the numbers live in `lexicon/weights.json`; these are the required defaults)
- Risk is an integer 0 to 100: a clamped weighted sum of the strongest signal per type plus
  combination bonuses.
- AUTHORITY_CLAIM together with PAYMENT_DEMAND sets stage 5 and risk ≥ 85, in any order and
  with any noise around them.
- CREDENTIAL_REQUEST or REMOTE_ACCESS alone sets risk ≥ 70. ISOLATION_DEMAND alone sets risk ≥ 50.
- LEGIT_MARKER lowers risk only when no stage-5 signal is present.
- Within a session the stage never goes down, and stage 5 is absorbing.
- Thresholds: cut-in and taar at stage ≥ 3 or risk ≥ 50; the keen at stage 5 or risk ≥ 70.
- Fusion keeps the maximum confidence per signal type across sources. It must be commutative and
  idempotent.
- An LLM signal counts only if its evidence is a verbatim substring of the redacted window and
  its confidence is ≥ 0.6. A lexicon hit, or the same signal in a second utterance, can confirm a
  lower-confidence LLM signal.
- Verdicts carry a plain-language explanation built from templates, never free model text.
- The result does not depend on `lang`: equal signal sets give equal verdicts.

## Redaction (runs in the browser and again in the Worker)
1. Normalise Devanagari (०-९) and Tamil (௦-௯) digits to ASCII. Turn spoken digit words in
   English, and a short Hindi and Tamil list, into digits.
2. Replace runs of ≥ 6 digits, allowing spaces or hyphens between them, with `[NUM]`.
3. Replace UPI IDs, emails, PAN (`AAAAA9999A`), IFSC codes and card numbers with typed tokens.
4. Redaction is idempotent and leaves text with no PII pattern unchanged.

## Lexicons and prompts
- One JSON file per signal type and language: en, hi, ta, plus Hinglish and Tanglish in
  romanised and native script.
- Prompt files are versioned (`prompts/signal-extractor.v1.md`). Each one states its role, task,
  constraints, input format, output schema, refusal rule (empty or non-conversation input →
  `{"signals": []}`) and few-shot examples taken from the train split only.

## Corpus and evaluation honesty
- Scripts follow `packages/corpus/SCHEMA.md`, one JSON object per line.
- The split is deterministic (fixed seed, stratified by family, label and language) and runs once.
- Build lexicons from **train** only. Tune weights on **dev** only. Never read **heldout** for
  lexicons, prompts or examples.
- Run held-out evaluation at most three times in total, and log each run with its numbers in
  docs/DECISIONS.md.
- Engine code never imports the corpus.
- Publish the real held-out numbers whatever they are. Every published number comes from
  `docs/eval/*.json` via `docs/claims.json`.
