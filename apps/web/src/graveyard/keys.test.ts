import { EXPLANATION_KEYS, FAMILY_OR_UNKNOWN } from "@keen/engine";
import { describe, expect, it } from "vitest";
import { DEFAULT_BUNDLE } from "../i18n/bundle.ts";
import { explanationKey, familyKey } from "./keys.ts";

describe("locale keys for a tombstone", () => {
  it("maps every explanation key to a graveyard.explain.* key that exists in all three languages", () => {
    for (const key of EXPLANATION_KEYS) {
      const mapped = explanationKey(key);
      expect(mapped.startsWith("graveyard.explain.")).toBe(true);
      for (const lang of ["en", "hi", "ta"] as const) expect(DEFAULT_BUNDLE[lang][mapped], `${lang} ${mapped}`).toBeTruthy();
    }
  });
  it("maps every family and unknown to a key that exists in all three languages", () => {
    for (const family of FAMILY_OR_UNKNOWN) {
      for (const lang of ["en", "hi", "ta"] as const) expect(DEFAULT_BUNDLE[lang][familyKey(family)], `${lang} ${family}`).toBeTruthy();
    }
  });
  it("has five plain stage labels from the shared locale set", () => {
    for (const stage of [1, 2, 3, 4, 5]) expect(DEFAULT_BUNDLE.en[`stage.${stage}.plain`]).toBeTruthy();
  });
  it("uses distinct keys, so two explanations never share a line", () => {
    const mapped = EXPLANATION_KEYS.map(explanationKey);
    expect(new Set(mapped).size).toBe(mapped.length);
  });
});
