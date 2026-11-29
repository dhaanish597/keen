// Helpers shared by the step-level property tests.
import type { SessionState, StepInput } from "../../src/api.ts";
import type { EngineConfig } from "../../src/config/load.ts";
import { initialState, step, type StepResult } from "../../src/step.ts";
import { FIXTURE_CONFIG } from "./fixtures/lexicon.ts";

export const SESSION_ID = "S0123456789abcde";

// Runs a whole session and returns every step result.
export function runSession(
  inputs: readonly StepInput[],
  config: EngineConfig = FIXTURE_CONFIG,
  start: SessionState = initialState(SESSION_ID),
): readonly StepResult[] {
  const results: StepResult[] = [];
  let state = start;
  for (const input of inputs) {
    const result = step(state, input, config);
    results.push(result);
    state = result.state;
  }
  return results;
}

// The same fixture lexicon with different (schema-valid) weights.
export function withWeights(weights: EngineConfig["weights"]): EngineConfig {
  return { ...FIXTURE_CONFIG, weights };
}
