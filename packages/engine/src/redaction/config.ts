// Schema for lexicon/redaction.json: digit words, the run length and the card bounds.
import { z } from "zod";
import raw from "../../lexicon/redaction.json" with { type: "json" };
import { EngineConfigError } from "../errors.ts";

export const REDACTION_CONFIG_FILE = "lexicon/redaction.json";

// Word boundaries and run separators (requirements glossary). A digit word may contain none.
const BOUNDARY = /[\s\-–—.,()+/!?:;"[\]।]/u;
const DIGIT_CHAR = /[0-9०-९௦-௯]/u;

const DigitWord = z
  .string()
  .min(1)
  .refine((word) => !BOUNDARY.test(word), "contains a separator or boundary")
  .refine((word) => !DIGIT_CHAR.test(word), "contains a digit character");
const DigitValue = z.number().int().min(0).max(9);
const Language = z.record(DigitWord, DigitValue);

interface WordEntry {
  readonly path: readonly (string | number)[];
  readonly word: string;
  readonly meaning: string;
}

function* entries(config: RawConfig): Generator<WordEntry> {
  for (const lang of ["en", "hi", "ta"] as const) {
    for (const [word, value] of Object.entries(config.units[lang])) {
      yield { path: ["units", lang, word], word, meaning: `unit:${value}` };
    }
  }
  for (const [word, value] of Object.entries(config.teens)) {
    yield { path: ["teens", word], word, meaning: `teen:${value}` };
  }
  for (const [word, value] of Object.entries(config.tens)) {
    yield { path: ["tens", word], word, meaning: `tens:${value}` };
  }
  for (const [word, value] of Object.entries(config.multipliers)) {
    yield { path: ["multipliers", word], word, meaning: `multiplier:${value}` };
  }
}

function noConflictingWords(config: RawConfig, ctx: z.RefinementCtx): void {
  const seen = new Map<string, string>();
  for (const entry of entries(config)) {
    const key = entry.word.toLowerCase();
    const earlier = seen.get(key);
    if (earlier !== undefined && earlier !== entry.meaning) {
      ctx.addIssue({ code: "custom", message: "word listed with two meanings", path: [...entry.path] });
    }
    if (earlier === undefined) seen.set(key, entry.meaning);
  }
}

const RawSchema = z.object({
  version: z.literal(1),
  review: z.enum(["pending", "done"]),
  minDigitRun: z.literal(6),
  card: z.object({ minDigits: z.literal(13), maxDigits: z.literal(19) }),
  units: z.object({ en: Language, hi: Language, ta: Language }),
  teens: z.record(DigitWord, z.string().regex(/^1[0-9]$/)),
  tens: z.record(DigitWord, z.number().int().min(2).max(9)),
  multipliers: z.record(DigitWord, z.union([z.literal(2), z.literal(3)])),
});
type RawConfig = z.infer<typeof RawSchema>;

export const RedactionConfigSchema = RawSchema.superRefine(noConflictingWords);
export type RedactionConfig = z.infer<typeof RedactionConfigSchema>;

// Parses raw data. Throws EngineConfigError naming the first failing path, never a value.
export function parseRedactionConfig(raw: unknown): RedactionConfig {
  const result = RedactionConfigSchema.safeParse(raw);
  if (result.success) return result.data;
  const path = (result.error.issues[0]?.path ?? []).map(String).join(".");
  throw new EngineConfigError(REDACTION_CONFIG_FILE, path);
}

// Parsed once at module load. A bad data file stops the engine tests instead of leaking numbers.
export const REDACTION_CONFIG: RedactionConfig = parseRedactionConfig(raw);
