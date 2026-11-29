import { describe, expect, it } from "vitest";
import { redact } from "../../src/redaction/redact.ts";

describe("redact", () => {
  it("R3.5 returns ordinary speech unchanged", () => {
    for (const text of [
      "one minute", "ek baar", "do din mein", "rendu naal", "2 hours",
      "fifty thousand rupees", "twenty twenty six", "", "hello there",
    ]) {
      expect(redact(text), text).toBe(text);
    }
  });

  it("R3.6 replaces a dictated number with one typed token", () => {
    for (const text of [
      "nine eight seven six five four", "double nine eight seven six five", "९८७६५४",
      "௯௮௭௬௫௪", "12345 67890", "12-34-56",
    ]) {
      expect(redact(text), text).toBe("[NUM]");
    }
  });

  it("R3.1 keeps the text around a run and replaces from first to last unit", () => {
    expect(redact("my number is 98765 43210 ok")).toBe("my number is [NUM] ok");
    expect(redact("call +91 98765-43210.")).toBe("call +[NUM].");
    expect(redact("otp nine eight seven six five four, thanks")).toBe("otp [NUM], thanks");
    expect(redact("one 1 2 3 4 5 six!")).toBe("[NUM]!");
  });

  it("R3.3 measures a run that mixes scripts and words", () => {
    expect(redact("नौ 8 seven ௬ five double 4 x")).toBe("[NUM] x");
  });

  it("R3.2 leaves a run of five alone, and a run broken by a letter or !", () => {
    expect(redact("12345")).toBe("12345");
    expect(redact("123!456")).toBe("123!456");
    expect(redact("123a456")).toBe("123a456");
    expect(redact("ninety eight ninety eight seven")).toBe("ninety eight ninety eight seven");
  });

  it("R4.1 replaces a Luhn-valid card number with [CARD]", () => {
    expect(redact("card 4111 1111 1111 1111 expires soon")).toBe("card [CARD] expires soon");
    expect(redact("4111-1111-1111-1111")).toBe("[CARD]");
  });

  it("R4.2 replaces a non-Luhn run of 16 digits with [NUM]", () => {
    expect(redact("4111 1111 1111 1112")).toBe("[NUM]");
  });

  it("R5.5 lets an IFSC win over [NUM] and a digit-only UPI local part win too", () => {
    expect(redact("ABCD0123456")).toBe("[IFSC]");
    expect(redact("pay 9876543210@okbank now")).toBe("pay [UPI] now");
    expect(redact("a@bank.x 123456")).toBe("[UPI].x [NUM]");
  });

  it("R5.1 replaces EMAIL, PAN and UPI in running text", () => {
    expect(redact("mail ramesh.k@example.com or ramesh@okbank, PAN abcde1234f")).toBe("mail [EMAIL] or [UPI], PAN [PAN]");
  });

  it("R6.3 leaves typed tokens already in the text unchanged", () => {
    const text = "[NUM] [CARD] [UPI] [EMAIL] [PAN] [IFSC] 12";
    expect(redact(text)).toBe(text);
    expect(redact("[NUM] 123456")).toBe("[NUM] [NUM]");
  });

  it("R1.5 copies characters outside spans byte for byte, with no normalisation", () => {
    const decomposed = "e\u0301 \u0041\u030a ﬁ ǅ İ  ß\u00a0\t";
    expect(redact(decomposed)).toBe(decomposed);
    expect(redact(`${decomposed} 123456 ${decomposed}`)).toBe(`${decomposed} [NUM] ${decomposed}`);
    expect(redact("पाँच  Nine—x")).toBe("पाँच  Nine—x");
  });

  it("R1.3 returns a string for lone surrogates", () => {
    expect(redact("\ud800")).toBe("\ud800");
    expect(redact("\udc00 123456 \ud800")).toBe("\udc00 [NUM] \ud800");
  });

  it("R6.4 leaves no PAN behind a replaced number", () => {
    const out = redact("1234567ABCDE1234F");
    expect(out).toBe(redact(out));
  });
});
