import { describe, expect, it } from "vitest";
import { languageFromNavigator } from "./browser-lang.ts";
describe("languageFromNavigator (seance-view R10.1)", () => {
  it.each([
    [["hi-IN", "en"], "hi"], [["ta"], "ta"], [["en-GB"], "en"], [["fr-FR", "ta-IN"], "ta"], [["fr"], "en"], [[], "en"], [["HI-in"], "hi"],
  ] as const)("%j gives %s", (languages, expected) => {
    expect(languageFromNavigator(languages)).toBe(expected);
  });
});
