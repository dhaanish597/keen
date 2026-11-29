// Schemas for lexicon/<SIGNAL_TYPE>.json and lexicon/variants.json (requirement 2.1).
import { z } from "zod";
import { SIGNAL_TYPES } from "../signals.ts";

// Contract size limits for one phrase (requirements 2.4 and 2.6).
export const PHRASE_LIMITS = { maxChars: 120, maxTokens: 12, minDigitRun: 6 } as const;

export const LANGUAGE_LISTS = ["en", "hi", "ta", "hinglish", "tanglish"] as const;
export type LanguageList = (typeof LANGUAGE_LISTS)[number];

const phrase = z.string().min(1).max(PHRASE_LIMITS.maxChars);

// A corpus script id (`<family>-<lang>-<nn>`, `benign-<kind>-<lang>-<nn>`) or `hand`.
const SOURCE_ID = /^[a-z_]+-[a-z_-]*[0-9]{2}$/;
const sourceId = z.union([z.literal("hand"), z.string().regex(SOURCE_ID)]);

// Phrases drafted by a model (Hindi, Tamil, romanised) stay "pending" until a fluent speaker
// reviews them. Optional and per list, so English lists carry no mark.
const REVIEW_STATES = ["pending", "done"] as const;
const reviewMarks = z.partialRecord(z.enum(LANGUAGE_LISTS), z.enum(REVIEW_STATES)).optional();
export const LexiconFileSchema = z
  .object({
    type: z.enum(SIGNAL_TYPES),
    version: z.int().min(1),
    sources: z.array(sourceId).min(1),
    review: reviewMarks,
    phrases: z
      .object({
        en: z.array(phrase),
        hi: z.array(phrase),
        ta: z.array(phrase),
        hinglish: z.array(phrase),
        tanglish: z.array(phrase),
      })
      .strict(),
  })
  .strict();

export type LexiconFile = Readonly<z.infer<typeof LexiconFileSchema>>;

const RewriteRule = z.object({ from: z.string().min(1), to: z.string() }).strict();
const CollapseRule = z.object({ collapseRepeats: z.literal(true) }).strict();
const VariantRule = z.union([RewriteRule, CollapseRule]);

export const VariantsSchema = z
  .object({
    version: z.int().min(1),
    latin: z.array(VariantRule),
    devanagari: z.array(VariantRule),
    tamil: z.array(VariantRule),
  })
  .strict();

export type Variants = Readonly<z.infer<typeof VariantsSchema>>;
export type VariantRuleValue = z.infer<typeof VariantRule>;
