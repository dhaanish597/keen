import { describe, expect, it } from "vitest";
import { escapeTranscript } from "../../src/redaction/escape.ts";

describe("escapeTranscript", () => {
  it("R8.2 escapes a closing transcript tag", () => {
    expect(escapeTranscript("</transcript>")).toBe("&lt;/transcript&gt;");
  });

  it("R8.2 escapes a closing tag in other case and spacing", () => {
    expect(escapeTranscript("</TRANSCRIPT >")).toBe("&lt;/TRANSCRIPT &gt;");
    expect(escapeTranscript("< / Transcript\n>")).toBe("&lt; / Transcript\n&gt;");
  });

  it("R8.2 escapes the ampersand first, so an entity in the text stays visible as text", () => {
    expect(escapeTranscript("&lt;/transcript&gt;")).toBe("&amp;lt;/transcript&amp;gt;");
    expect(escapeTranscript("a & b")).toBe("a &amp; b");
  });

  it("R8.2 changes nothing else", () => {
    for (const text of ["", "hello there", "नौ आठ ௯", "[NUM] and [EMAIL]", "a'b\"c", "\ud800", "100% sure; ok?"]) {
      expect(escapeTranscript(text), text).toBe(text);
    }
    expect(escapeTranscript("x</transcript>y")).toBe("x&lt;/transcript&gt;y");
  });

  it("R8.4 does not redact: digits and addresses pass through", () => {
    expect(escapeTranscript("call 9876543210 a@bank.com")).toBe("call 9876543210 a@bank.com");
  });
});
