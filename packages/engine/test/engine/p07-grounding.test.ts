import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { redactWindow } from "../../src/redaction/index.ts";
import { ENGINE_CONFIG } from "../../src/config/load.ts";
import { bundledSession, session } from "./arbitraries.ts";
import { runSession } from "./session-helpers.ts";

describe("P07 · R8.9 accepted evidence is grounded in the redacted window", () => {
  it("P07 · R8.9 every accepted signal quotes the redacted text of its own utterance", () => {
    fc.assert(
      fc.property(session, (inputs) => {
        const results = runSession(inputs);
        results.forEach((result, i) => {
          const window = inputs[i]?.window ?? [];
          const redacted = new Map(
            window.map((u, j) => [u.id, redactWindow(window.map((x) => x.text))[j] ?? ""] as const),
          );
          for (const signal of result.accepted) {
            const text = redacted.get(signal.utteranceId);
            expect(text, `utterance ${signal.utteranceId} is in the window`).toBeDefined();
            expect(text?.includes(signal.evidence)).toBe(true);
          }
        });
      }),
      { numRuns: 300 },
    );
  });

  it("P07 · R4.4 candidates that claim source lexicon change nothing", () => {
    fc.assert(
      fc.property(session, (inputs) => {
        const forged = inputs.map((input) => ({
          ...input,
          candidates: input.candidates.map((c) => ({ ...c, source: "lexicon" as const })),
        }));
        const bare = inputs.map((input) => ({ ...input, candidates: [] }));
        expect(runSession(forged)).toEqual(runSession(bare));
      }),
      { numRuns: 100 },
    );
  });

  it("P07 · R8.9 the generator reaches accepted model signals, so the property is not vacuous", () => {
    const samples = fc.sample(session, 100);
    const accepted = samples.flatMap((inputs) => runSession(inputs).flatMap((r) => r.accepted));
    expect(accepted.some((s) => s.source === "llm")).toBe(true);
    expect(accepted.some((s) => s.source === "lexicon")).toBe(true);
  });

  it("P07 · R8.9 holds against the bundled lexicon: every accepted signal quotes its redacted utterance", () => {
    fc.assert(
      fc.property(bundledSession, (inputs) => {
        const results = runSession(inputs, ENGINE_CONFIG);
        results.forEach((result, i) => {
          const window = inputs[i]?.window ?? [];
          const texts = redactWindow(window.map((u) => u.text));
          for (const signal of result.accepted) {
            const at = window.findIndex((u) => u.id === signal.utteranceId);
            expect(at, `utterance ${signal.utteranceId} is in the window`).toBeGreaterThanOrEqual(0);
            expect(texts[at]?.includes(signal.evidence)).toBe(true);
          }
        });
      }),
      { numRuns: 300 },
    );
  });

  it("P07 · R8.9 the bundled generator reaches lexicon signals of several types", () => {
    const types = new Set(
      fc.sample(bundledSession, 100).flatMap((inputs) => runSession(inputs, ENGINE_CONFIG).flatMap((r) => r.accepted.map((s) => s.type))),
    );
    expect(types.size).toBeGreaterThanOrEqual(8);
  });
});
