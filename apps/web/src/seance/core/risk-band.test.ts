import { ENGINE_CONFIG } from "@keen/engine";
import { describe, expect, it } from "vitest";
import { riskBand } from "./risk-band.ts";
const { cutIn, keen } = ENGINE_CONFIG.weights.thresholds;
describe("riskBand (seance-view R4.3)", () => {
  it("is low below the cut-in threshold, raised from it, and high from the keen threshold", () => {
    expect(riskBand(0, ENGINE_CONFIG.weights)).toBe("low");
    expect(riskBand(cutIn.risk - 1, ENGINE_CONFIG.weights)).toBe("low");
    expect(riskBand(cutIn.risk, ENGINE_CONFIG.weights)).toBe("raised");
    expect(riskBand(keen.risk - 1, ENGINE_CONFIG.weights)).toBe("raised");
    expect(riskBand(keen.risk, ENGINE_CONFIG.weights)).toBe("high");
    expect(riskBand(100, ENGINE_CONFIG.weights)).toBe("high");
  });
  it("reads the thresholds it is given, not constants", () => {
    const weights = { thresholds: { cutIn: { stage: 3, risk: 50 }, keen: { stage: 5, risk: 70 } } } as const;
    expect(riskBand(60, weights)).toBe("raised");
  });
});
