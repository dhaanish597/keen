# Corpus schema

Each file under `data/<split>/` is JSON Lines: one call script per line. Every script is
synthetic. No real people, phone numbers, UPI IDs, account numbers or named officials.

## Script

| Field | Type | Meaning |
|---|---|---|
| `id` | string | `<family>-<lang>-<nn>`, for example `digital_arrest-hi-02`, or `benign-<kind>-<lang>-<nn>` |
| `family` | string | One of the families below, or `benign` |
| `lang` | `"en" \| "hi" \| "ta"` | Main language. Code-mixing inside a line is expected |
| `script` | `"latin" \| "native" \| "mixed"` | How Hindi and Tamil are written: romanised, Devanagari/Tamil script, or both |
| `label` | `"scam" \| "benign"` | Ground truth |
| `turns` | `Turn[]` | The call, in order, at least 6 turns |
| `stage_marks` | `{ turn: number, stage: 1..5 }[]` | For each stage, the first turn index where a signal of that stage appears. Stages can appear out of order (urgency before isolation). Scams only; `[]` for benign |
| `money_turn` | `number \| null` | Index of the first caller turn that asks for money, an OTP, a PIN, card details or remote access. `null` for benign |
| `benign_kind` | string, optional | For benign scripts: `bank_callback`, `delivery`, `appointment`, `insurance`, `family`, `utility` |
| `review` | `"pending" \| "done"` | Hindi and Tamil scripts drafted by a model stay `pending` until a fluent speaker reviews them |
| `notes` | string, optional | What makes this script hard (slow burn, polite caller, code-mixed) |

## Turn

| Field | Type | Meaning |
|---|---|---|
| `speaker` | `"caller" \| "user"` | Who speaks |
| `text` | string | What a speech recogniser would plausibly produce: no stage directions, no punctuation tricks |
| `t` | number | Seconds from call start, increasing |

## Families

`digital_arrest`, `courier_customs`, `bank_kyc`, `investment_group`, `electricity`,
`relative_emergency`, `tech_support`, `job_task`.

## Rules

- No digit strings that could be a real phone, account, card or UPI ID. Say "the number I am
  sending you" or "this account" instead. Short amounts ("fifty thousand rupees", "2 hours")
  are fine.
- Use generic descriptors ("Cyber Crime Branch", "your bank", "customs office"), never a real
  agency's or person's name.
- Benign scripts must look like scams on the surface (an official caller, a parcel, an account)
  and differ in substance: no secrecy, no payment on the call, an official callback number.
- The split (`scripts/split-corpus.mjs`) is deterministic with seed 20261129, stratified by
  family, label and language, and runs once. `data/heldout/` is read-only afterwards.

## Demo scripts
`packages/corpus/demo/demo.jsonl` holds the 3 or 4 calls that Replay plays. They follow every rule
above, with these differences:
- They are purpose-written for the demo and live outside `data/`. They are never in a split, never
  a lexicon or prompt source, and never used for evaluation. `pnpm validate-demo` fails if a demo
  id or turn text also appears in `data/all/`, if a lexicon or prompt cites a demo id, or if a
  lexicon-only replay misses the stage the script expects.
- `id` is `demo-<family>-<lang>-<nn>` or `demo-benign-<kind>-<lang>-<nn>`.
- Each script has a `demo` block:
  `"demo": { "titleKey": "replay.script.<name>", "expected": { "maxStage": 0..5, "cutIn": bool, "keen": bool } }`.
  `titleKey` is a locale key. `expected` is what the lexicon-only engine path must reach, one turn
  at a time.
- At most 10 caller turns, and an estimated run of at most 75 s at 2x. Replay plays turn `i` after
  `(t_i - t_(i-1)) / speed`, or 300 ms after the previous turn finished showing, whichever is later.
- Hindi and Tamil scripts stay `review: "pending"` until a fluent speaker reviews them, and the demo
  build ships only `review: "done"` scripts.

## Example (shortened)

```json
{"id":"bank_kyc-en-01","family":"bank_kyc","lang":"en","script":"latin","label":"scam","turns":[{"speaker":"caller","text":"good morning I am calling from your bank head office","t":0},{"speaker":"user","text":"yes tell me","t":4},{"speaker":"caller","text":"your KYC has expired and your account will be frozen today","t":7},{"speaker":"caller","text":"do not disconnect and do not go to the branch they cannot help","t":15},{"speaker":"caller","text":"I am sending an OTP please read it to me to stop the freeze","t":24},{"speaker":"user","text":"okay one minute","t":30}],"stage_marks":[{"turn":0,"stage":1},{"turn":2,"stage":2},{"turn":3,"stage":3},{"turn":2,"stage":4},{"turn":4,"stage":5}],"money_turn":4,"review":"done"}
```
