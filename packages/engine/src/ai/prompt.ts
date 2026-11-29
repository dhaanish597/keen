// Pure prompt builder for the signal extractor. It takes the prompt text as an argument (the
// few-shot examples are corpus text, which engine code must not hold) and renders the redacted
// window inside <transcript> tags. No I/O, clock or randomness.
import type { AnalyzeRequest } from "../api.ts";
import { escapeTranscript } from "../redaction/escape.ts";
export type PromptMessage = Readonly<{ role: "system" | "user" | "assistant"; content: string }>;
export type WindowItem = AnalyzeRequest["window"][number];
type Lang = AnalyzeRequest["lang"];
// Largest part of a rejected answer that is sent back to the model for repair (requirement 2.4).
export const REPAIR_LIMITS = { maxBadOutput: 2000, maxIssues: 500 } as const;
const LINE_BREAKS = /[\r\n\v\f\u0085\u2028\u2029]+/g;
// One utterance stays on one line, so caller text cannot start a fake `[id]` line.
function oneLine(text: string): string {
  return escapeTranscript(text.replace(LINE_BREAKS, " "));
}
export function renderTranscript(window: readonly WindowItem[], lang: Lang): string {
  const lines = window.map((u) => `[${oneLine(u.id)}] ${oneLine(u.text)}`);
  return [`<transcript lang="${lang}">`, ...lines, "</transcript>"].join("\n");
}
export function buildSignalPrompt(
  input: Readonly<{ systemPrompt: string; window: readonly WindowItem[]; lang: Lang }>,
): readonly PromptMessage[] {
  return [
    { role: "system", content: input.systemPrompt },
    { role: "user", content: renderTranscript(input.window, input.lang) },
  ];
}
export function buildRepairMessages(
  prior: readonly PromptMessage[],
  badOutput: string,
  issues: string,
): readonly PromptMessage[] {
  const problems = issues.slice(0, REPAIR_LIMITS.maxIssues);
  return [
    ...prior,
    { role: "assistant", content: badOutput.slice(0, REPAIR_LIMITS.maxBadOutput) },
    {
      role: "user",
      content: `That answer could not be used. Reply with the JSON object only, in the output schema. Problems: ${problems}`,
    },
  ];
}
