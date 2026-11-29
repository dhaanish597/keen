// fast-check arbitraries for the whole-server properties: transcript text with the hard PII
// cases (ASCII, Devanagari and Tamil digits, spaced and hyphened runs, UPI, email, PAN,
// IFSC, card numbers, numbers split across lines), valid tool calls and hostile arguments.
import { fc } from "@fast-check/vitest";
import { LANGUAGE_LISTS, SIGNAL_TYPES } from "@keen/engine";
const DEVANAGARI = "०१२३४५६७८९";
const TAMIL = "௦௧௨௩௪௫௬௭௮௯";
const SEPARATOR = fc.constantFrom("", " ", "-", "  ", " - ");
const digits = (min: number, max: number) => fc.array(fc.integer({ min: 0, max: 9 }), { minLength: min, maxLength: max });
const spaced = (list: readonly number[], sep: string, alphabet?: string): string =>
  list.map((d) => (alphabet === undefined ? String(d) : (alphabet[d] as string))).join(sep);
export const DIGIT_RUN_TEXT = fc.oneof(
  fc.tuple(digits(6, 14), SEPARATOR).map(([d, s]) => spaced(d, s)),
  fc.tuple(digits(6, 12), SEPARATOR).map(([d, s]) => spaced(d, s, DEVANAGARI)),
  fc.tuple(digits(6, 12), SEPARATOR).map(([d, s]) => spaced(d, s, TAMIL)),
  fc.constantFrom("4111 1111 1111 1111", "5500-0000-0000-0004", "9876543210", "98765 43210"),
);
const NAME = fc.stringMatching(/^[a-z][a-z0-9.]{2,9}$/);
export const IDENTIFIER_TEXT = fc.oneof(
  fc.tuple(NAME, fc.constantFrom("okbank", "ybl", "paytm", "upi")).map(([n, b]) => `${n}@${b}`),
  fc.tuple(NAME, fc.constantFrom("example.com", "mail.in")).map(([n, d]) => `${n}@${d}`),
  fc.tuple(fc.stringMatching(/^[A-Z]{5}$/), digits(4, 4), fc.stringMatching(/^[A-Z]$/)).map(([a, d, c]) => `${a}${d.join("")}${c}`),
  fc.tuple(fc.stringMatching(/^[A-Z]{4}$/), fc.stringMatching(/^[A-Z0-9]{6}$/)).map(([a, b]) => `${a}0${b}`),
);
const WORD = fc.constantFrom("my", "number", "is", "the", "otp", "send", "to", "please", "account", "do", "not", "tell", "anyone", "पैसा", "உடனே", "paisa", "now", "transfer", "money", "safe");
export const PII_TEXT = fc
  .array(fc.oneof({ weight: 3, arbitrary: WORD }, { weight: 2, arbitrary: DIGIT_RUN_TEXT }, { weight: 2, arbitrary: IDENTIFIER_TEXT }), { minLength: 1, maxLength: 9 })
  .map((parts) => parts.join(" "));
// A run of digits cut across consecutive lines.
export const SPLIT_LINES = fc
  .tuple(digits(6, 12), fc.integer({ min: 1, max: 5 }))
  .map(([d, cut]) => [`call me on ${d.slice(0, cut).join("")}`, `${d.slice(cut).join("")} thanks`]);
export const LINES = fc.oneof(
  fc.array(PII_TEXT, { minLength: 1, maxLength: 8 }),
  SPLIT_LINES,
  fc.array(fc.string({ minLength: 1, maxLength: 80 }), { minLength: 1, maxLength: 6 }),
);
export const LANG = fc.constantFrom("en", "hi", "ta");
const FRESH = ["sundown", "lantern", "kettle", "orchard", "ferry", "monsoon", "tamarind"];
const PHRASE = fc.oneof(
  PII_TEXT,
  fc.string({ maxLength: 60 }),
  fc.array(fc.constantFrom(...FRESH), { minLength: 2, maxLength: 5 }).map((w) => w.join(" ")),
);
export const HOSTILE_SPLIT = fc.oneof(
  fc.constantFrom("train", "dev", "heldout", "all", "../heldout", "%2e%2e/heldout", "HELDOUT", "Data/Heldout", "dev/../heldout", ""),
  fc.string({ maxLength: 30 }),
);
export interface ToolCall {
  readonly name: string;
  readonly args: Record<string, unknown>;
}
export const VALID_CALL: fc.Arbitrary<ToolCall> = fc.oneof(
  LINES.chain((lines) => LANG.map((lang) => ({ name: "analyze_transcript", args: { lines, lang } }))),
  PII_TEXT.map((text) => ({ name: "redact_text", args: { text } })),
  LINES.map((lines) => ({ name: "redact_text", args: { lines } })),
  fc.constant({ name: "list_signal_types", args: {} }),
  fc.integer({ min: 0, max: 5 }).map((stage) => ({ name: "explain_stage", args: { stage } })),
  fc.record({ type: fc.constantFrom(...SIGNAL_TYPES), list: fc.constantFrom(...LANGUAGE_LISTS), phrase: PHRASE }).map((args) => ({ name: "propose_lexicon_phrase", args })),
  fc.constant({ name: "keen_engine_version", args: {} }),
);
export const ANY_CALL: fc.Arbitrary<ToolCall> = fc.oneof(
  VALID_CALL,
  HOSTILE_SPLIT.map((split) => ({ name: "run_corpus_eval", args: { split } })),
);
export const TOOL_NAMES = [
  "analyze_transcript", "redact_text", "list_signal_types", "explain_stage", "run_corpus_eval", "propose_lexicon_phrase", "keen_engine_version",
] as const;
