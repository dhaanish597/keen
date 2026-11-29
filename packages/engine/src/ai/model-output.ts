// Parses raw model text into signals. The model output is an untrusted proposal: only items that
// pass SignalSchema survive, `source` is always "llm", and a type outside the closed enum is
// dropped and counted. Grounding (evidence is a substring of the window) is a separate step.
import { z } from "zod";
import { ANALYZE_LIMITS } from "../api.ts";
import { SIGNAL_TYPES, SignalSchema } from "../signals.ts";
import type { Signal } from "../signals.ts";
export type ModelParse =
  | Readonly<{ ok: true; signals: readonly Signal[]; droppedUnknown: number; droppedInvalid: number }>
  | Readonly<{ ok: false; issues: string }>;
export const MODEL_OUTPUT_LIMITS = { maxIssues: 500, maxIssueItems: 6 } as const;
const EnvelopeSchema = z.object({ signals: z.array(z.unknown()).max(ANALYZE_LIMITS.maxSignals) });
const KNOWN_TYPES: ReadonlySet<string> = new Set(SIGNAL_TYPES);
type Item = Readonly<{ kind: "ok"; signal: Signal } | { kind: "unknown" } | { kind: "invalid"; issues: string }>;
// Zod paths and messages only. Messages name expected types, never the received value.
function describeIssues(error: z.ZodError, index: number): string {
  return error.issues
    .slice(0, MODEL_OUTPUT_LIMITS.maxIssueItems)
    .map((issue) => `signals.${index}${issue.path.length > 0 ? "." : ""}${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
}
function parseItem(value: unknown, index: number): Item {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { kind: "invalid", issues: `signals.${index}: expected an object` };
  }
  const raw = value as Record<string, unknown>;
  if (typeof raw["type"] === "string" && !KNOWN_TYPES.has(raw["type"])) return { kind: "unknown" };
  const candidate = {
    type: raw["type"],
    confidence: raw["confidence"],
    evidence: raw["evidence"],
    utteranceId: raw["utteranceId"],
    source: "llm",
  };
  const parsed = SignalSchema.safeParse(candidate);
  return parsed.success
    ? { kind: "ok", signal: parsed.data }
    : { kind: "invalid", issues: describeIssues(parsed.error, index) };
}
function tally(items: readonly Item[]): ModelParse {
  const signals: Signal[] = [];
  const problems: string[] = [];
  let droppedUnknown = 0;
  for (const item of items) {
    if (item.kind === "ok") signals.push(item.signal);
    else if (item.kind === "unknown") droppedUnknown += 1;
    else problems.push(item.issues);
  }
  if (signals.length === 0 && droppedUnknown === 0 && problems.length > 0) {
    return { ok: false, issues: problems.join("; ").slice(0, MODEL_OUTPUT_LIMITS.maxIssues) };
  }
  return { ok: true, signals, droppedUnknown, droppedInvalid: problems.length };
}
export function parseModelOutput(raw: string): ModelParse {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, issues: "The output is not valid JSON." };
  }
  const envelope = EnvelopeSchema.safeParse(json);
  if (!envelope.success) {
    const paths = envelope.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    return { ok: false, issues: paths.join("; ").slice(0, MODEL_OUTPUT_LIMITS.maxIssues) };
  }
  return tally(envelope.data.signals.map(parseItem));
}
