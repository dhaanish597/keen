// Session builders for the legitimate-talk properties (P08), shared by the fixture lexicon and
// the bundled one.
import fc from "fast-check";
import type { StepInput } from "../../src/api.ts";
import type { EngineConfig } from "../../src/config/load.ts";
import { matchWindow } from "../../src/matcher.ts";
import { redactWindow } from "../../src/redaction/index.ts";
import { legitCandidates, windowOf } from "./arbitraries.ts";

const STEP_MS = 1000;
const MAX_STEPS = 30;

function legitInput(text: fc.Arbitrary<string>): fc.Arbitrary<Omit<StepInput, "now">> {
  return windowOf(text).chain((window) =>
    fc.record({ lang: fc.constantFrom("en", "hi", "ta"), window: fc.constant(window), candidates: legitCandidates(window) }),
  );
}

// R8.8's domain: every window is neutral text, that is, the Matcher finds nothing but
// LEGIT_MARKER in it. Other windows are excluded by precondition and counted.
export function isNeutral(window: StepInput["window"], config: EngineConfig): boolean {
  const texts = redactWindow(window.map((u) => u.text));
  const redacted = window.map((u, i) => ({ ...u, text: texts[i] ?? u.text }));
  return matchWindow(redacted, config).every((s) => s.type === "LEGIT_MARKER");
}

export function legitSession(text: fc.Arbitrary<string>): fc.Arbitrary<StepInput[]> {
  return fc
    .array(legitInput(text), { minLength: 1, maxLength: MAX_STEPS })
    .map((inputs) => inputs.map((input, i) => ({ ...input, now: (i + 1) * STEP_MS })));
}

