// Parses and compiles the lexicon, weights and variants data. Any problem throws
// EngineConfigError naming the file and the field path, never the phrase itself.
import type { z } from "zod";
import { EngineConfigError } from "../errors.ts";
import { tokenize } from "../normalize.ts";
import { SIGNAL_TYPES, type SignalType } from "../signals.ts";
import { BUNDLED_RAW } from "./bundled.ts";
import {
  LANGUAGE_LISTS,
  LexiconFileSchema,
  PHRASE_LIMITS,
  VariantsSchema,
  type LexiconFile,
  type Variants,
} from "./lexicon-schema.ts";
import { WeightsSchema, type Weights } from "./weights-schema.ts";

export interface RawConfig {
  readonly lexicon: Readonly<Record<string, unknown>>;
  readonly weights: unknown;
  readonly variants: unknown;
}

export interface CompiledPhrase {
  readonly type: SignalType;
  readonly tokens: readonly string[];
}

export interface CompiledLexicon {
  readonly byFirstToken: ReadonlyMap<string, readonly CompiledPhrase[]>;
  readonly phraseCount: number;
}

export interface EngineConfig {
  readonly lexicon: CompiledLexicon;
  readonly weights: Weights;
  readonly variants: Variants;
}

export interface CompileOptions {
  // Pass `redact` from the redaction module to reject phrases that redaction would change.
  readonly redact?: (text: string) => string;
}

const WEIGHTS_FILE = "lexicon/weights.json";
const VARIANTS_FILE = "lexicon/variants.json";
const DIGIT_RUN = new RegExp(`(?:\\p{Nd}[\\s-]*){${PHRASE_LIMITS.minDigitRun}}`, "u");

function lexiconFileName(type: string): string {
  return `lexicon/${type}.json`;
}

function parseWith<S extends z.ZodType>(schema: S, value: unknown, file: string): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new EngineConfigError(file, (result.error.issues[0]?.path ?? []).map(String).join("."));
}

function parseLexiconFiles(raw: RawConfig): readonly LexiconFile[] {
  for (const key of Object.keys(raw.lexicon)) {
    if (!(SIGNAL_TYPES as readonly string[]).includes(key)) {
      throw new EngineConfigError(lexiconFileName(key), "");
    }
  }
  return SIGNAL_TYPES.map((type) => {
    const file = lexiconFileName(type);
    if (!Object.hasOwn(raw.lexicon, type)) throw new EngineConfigError(file, "");
    const parsed = parseWith(LexiconFileSchema, raw.lexicon[type], file);
    if (parsed.type !== type) throw new EngineConfigError(file, "type");
    return parsed;
  });
}

function checkPhrase(
  phrase: string,
  tokens: readonly string[],
  redact: CompileOptions["redact"],
): boolean {
  if (tokens.length === 0 || tokens.length > PHRASE_LIMITS.maxTokens) return false;
  if (DIGIT_RUN.test(phrase)) return false;
  return redact === undefined || redact(phrase) === phrase;
}

function compileLexicon(
  files: readonly LexiconFile[],
  variants: Variants,
  options: CompileOptions,
): CompiledLexicon {
  const seen = new Set<string>();
  const index = new Map<string, CompiledPhrase[]>();
  for (const file of files) {
    for (const list of LANGUAGE_LISTS) {
      file.phrases[list].forEach((phrase, i) => {
        const where = [lexiconFileName(file.type), `phrases.${list}.${i}`] as const;
        const tokens = tokenize(phrase, variants).map((t) => t.norm);
        if (!checkPhrase(phrase, tokens, options.redact)) throw new EngineConfigError(...where);
        const key = tokens.join(" ");
        if (seen.has(key)) throw new EngineConfigError(...where);
        seen.add(key);
        const first = tokens[0] as string;
        index.set(first, [...(index.get(first) ?? []), { type: file.type, tokens }]);
      });
    }
  }
  return { byFirstToken: index, phraseCount: seen.size };
}

export function compileConfig(raw: RawConfig, options: CompileOptions = {}): EngineConfig {
  const variants = parseWith(VariantsSchema, raw.variants, VARIANTS_FILE);
  const weights = parseWith(WeightsSchema, raw.weights, WEIGHTS_FILE);
  const files = parseLexiconFiles(raw);
  return { lexicon: compileLexicon(files, variants, options), weights, variants };
}

export const ENGINE_CONFIG: EngineConfig = compileConfig(BUNDLED_RAW);
