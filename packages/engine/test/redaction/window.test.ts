import { describe, expect, it } from "vitest";
import { redact, redactWindow } from "../../src/redaction/redact.ts";

describe("redactWindow", () => {
  it("R7.2 replaces both halves of a number split across two texts", () => {
    expect(redactWindow(["I am at nine eight seven", "six five four"])).toEqual(["I am at [NUM]", "[NUM]"]);
  });

  it("R7.2 replaces the pieces of a number split across three texts", () => {
    expect(redactWindow(["call 12", "34", "56 now"])).toEqual(["call [NUM]", "[NUM]", "[NUM] now"]);
  });

  it("R7.1 measures the run as if the texts were joined with one space", () => {
    expect(redactWindow(["123", "456"])).toEqual(["[NUM]", "[NUM]"]);
    expect(redactWindow(["123", "45"])).toEqual(["123", "45"]);
    expect(redactWindow(["123!", "456"])).toEqual(["123!", "456"]);
    expect(redactWindow(["123a", "456"])).toEqual(["123a", "456"]);
  });

  it("R7.2 leaves a text with only a separator between two pieces alone", () => {
    expect(redactWindow(["123", "-", "456"])).toEqual(["[NUM]", "-", "[NUM]"]);
  });

  it("R4.1 marks a card number cut in the middle as [CARD] in both texts", () => {
    expect(redactWindow(["card 4111 1111", "1111 1111 ok"])).toEqual(["card [CARD]", "[CARD] ok"]);
  });

  it("R2.2 counts a tens word and its unit word across texts as one unit", () => {
    expect(redactWindow(["twenty", "one 2 3 4 5"])).toEqual(["[NUM]", "[NUM]"]);
  });

  it("R7.3 returns as many texts as it was given and keeps empty texts", () => {
    expect(redactWindow([])).toEqual([]);
    expect(redactWindow([""])).toEqual([""]);
    expect(redactWindow(["123", "", "456"])).toEqual(["[NUM]", "", "[NUM]"]);
    expect(redactWindow(["", "", ""])).toEqual(["", "", ""]);
  });

  it("R7.4 equals texts.map(redact) when no run spans a boundary", () => {
    const window = ["hello 123456 and ramesh@okbank", "one minute", "ABCD0123456", "ok"];
    expect(redactWindow(window)).toEqual(window.map(redact));
  });

  it("R1.1 redact is redactWindow of one text", () => {
    for (const text of ["", "nine eight seven six five four", "a@bank.x 123456", "1234567ABCDE1234F"]) {
      expect(redactWindow([text])).toEqual([redact(text)]);
    }
  });

  it("R7.5 is idempotent on a split number that exposes a PAN", () => {
    const once = redactWindow(["1234", "567ABCDE1234F"]);
    expect(once).toEqual(["[NUM]", "[NUM][PAN]"]);
    expect(redactWindow(once)).toEqual(once);
  });

  it("R1.3 handles lone surrogates and a window of 100,000 empty texts", () => {
    expect(redactWindow(["\ud800", "\udc00 123456"])).toEqual(["\ud800", "\udc00 [NUM]"]);
    const many = Array.from({ length: 100_000 }, () => "1");
    expect(redactWindow(many).every((text) => text === "[NUM]")).toBe(true);
  });
});
