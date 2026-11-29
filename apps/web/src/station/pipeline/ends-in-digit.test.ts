import { describe, expect, it } from "vitest";
import { endsInDigitUnit } from "./ends-in-digit.ts";
describe("endsInDigitUnit", () => {
  it.each([
    ["my number is 98765", true],
    ["call me on 9 8 7", true],
    ["it is ninety", true],
    ["मेरा नंबर ९८७६", true],
    ["என் எண் ௯௮௭", true],
    ["nine eight seven", true],
    ["main ek", true],
    ["please wait a moment", false],
    ["", false],
    ["   ", false],
    ["the 4 of us went home", false],
    ["call 123456", false], // already a redacted run: nothing left to join
    ["हेलो", false],
  ])("%j → %s", (text, expected) => {
    expect(endsInDigitUnit(text)).toBe(expected);
  });
});
