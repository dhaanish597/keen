import { describe, expect, it } from "vitest";
import * as engine from "../../src/index.ts";

describe("public surface of @keen/engine", () => {
  it.each([
    "SIGNAL_TYPES",
    "STAGE_OF",
    "SignalSchema",
    "parseSignals",
    "ENGINE_CONFIG",
    "compileConfig",
    "EngineConfigError",
    "tokenize",
    "matchUtterance",
    "matchWindow",
    "groundSignals",
    "confirmSignals",
    "compareSignals",
    "fuse",
    "fuseAll",
    "computeRisk",
    "candidateStage",
    "nextStage",
    "EXPLANATION_KEYS",
    "explain",
    "AnalyzeRequestSchema",
    "AnalyzeResponseSchema",
    "StepInputSchema",
    "VerdictSchema",
    "EngineEventSchema",
    "SessionStateSchema",
  ])("exports %s", (name) => {
    expect((engine as Record<string, unknown>)[name]).toBeDefined();
  });
});
