// The rules a proposed lexicon phrase must pass (requirement 5.2). Pure. Issues are fixed
// codes, so a rejection never repeats the phrase.
import { PHRASE_LIMITS, STAGE_OF, redact } from "@keen/engine";
import type { SignalType } from "@keen/engine";
export const ISSUE_CODES = [
  "too_long",
  "no_tokens",
  "too_many_tokens",
  "digit_run",
  "changes_under_redact",
  "duplicate",
  "single_token_stage5",
  "config_error",
] as const;
export type Issue = (typeof ISSUE_CODES)[number];
const DIGIT_RUN = new RegExp(`(?:\\p{Nd}[\\s-]*){${PHRASE_LIMITS.minDigitRun}}`, "u");
export interface PhraseFacts {
  readonly phrase: string;
  readonly type: SignalType;
  readonly tokens: readonly string[];
  readonly existingKeys: ReadonlySet<string>;
}
export function phraseIssues(facts: PhraseFacts): readonly Issue[] {
  const { phrase, type, tokens, existingKeys } = facts;
  const issues: Issue[] = [];
  if (phrase.length > PHRASE_LIMITS.maxChars) issues.push("too_long");
  if (tokens.length === 0) issues.push("no_tokens");
  if (tokens.length > PHRASE_LIMITS.maxTokens) issues.push("too_many_tokens");
  if (DIGIT_RUN.test(phrase)) issues.push("digit_run");
  if (redact(phrase) !== phrase) issues.push("changes_under_redact");
  
  if (tokens.length > 0 && existingKeys.has(tokens.join(" "))) issues.push("duplicate");
  if (STAGE_OF[type] === 5 && tokens.length === 1) issues.push("single_token_stage5");
  return issues;
}
