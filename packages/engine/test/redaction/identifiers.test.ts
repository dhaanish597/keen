import { describe, expect, it } from "vitest";
import { replaceIdentifiers } from "../../src/redaction/identifiers.ts";

describe("replaceIdentifiers: EMAIL and UPI", () => {
  it("R5.1 replaces an email address", () => {
    expect(replaceIdentifiers("ramesh.k@example.com")).toBe("[EMAIL]");
    expect(replaceIdentifiers("send to a+b%c_d-e@mail.example.co.in now")).toBe("send to [EMAIL] now");
    expect(replaceIdentifiers("RAMESH@EXAMPLE.COM")).toBe("[EMAIL]");
  });

  it("R5.1 keeps a sentence dot that follows an email", () => {
    expect(replaceIdentifiers("mail ramesh.k@example.com.")).toBe("mail [EMAIL].");
    expect(replaceIdentifiers("ramesh.k@example.com, thanks")).toBe("[EMAIL], thanks");
  });

  it("R5.2 replaces a UPI ID", () => {
    expect(replaceIdentifiers("ramesh@okbank")).toBe("[UPI]");
    expect(replaceIdentifiers("pay to ramesh.k-1@okbank please")).toBe("pay to [UPI] please");
  });

  it("R5.2 replaces a UPI ID whose local part is only digits", () => {
    expect(replaceIdentifiers("9876543210@okbank")).toBe("[UPI]");
  });

  it("R5.2 replaces the handle of a dotted address that is not an email", () => {
    expect(replaceIdentifiers("a@bank.x")).toBe("[UPI].x");
    expect(replaceIdentifiers("a@bank.c0m")).toBe("[UPI].c0m");
    expect(replaceIdentifiers("a@bank..com")).toBe("[UPI]..com");
  });

  it("R5.2 limits the handle to 64 letters", () => {
    const handle = "h".repeat(70);
    expect(replaceIdentifiers(`a@${handle}`)).toBe(`[UPI]${"h".repeat(6)}`);
  });

  it("R5.2 reads a UPI local part without + or %", () => {
    expect(replaceIdentifiers("a+b@bank")).toBe("a+[UPI]");
  });

  it("leaves an @ with no usable local part or handle alone", () => {
    for (const text of ["@bank", "a@b", "a@1bank", "x @ y", "a@", "@@@", "[EMAIL]@bank.org"]) {
      expect(replaceIdentifiers(text), text).toBe(text);
    }
  });

  it("keeps characters around replaced spans and handles several addresses", () => {
    expect(replaceIdentifiers("a@bank.com b@okbank c@x.org")).toBe("[EMAIL] [UPI] [EMAIL]");
    expect(replaceIdentifiers("a@b.com@c.org")).toBe("[EMAIL]@c.org");
  });
});

describe("replaceIdentifiers: PAN and IFSC", () => {
  it("R5.3 replaces a PAN in any case", () => {
    expect(replaceIdentifiers("abcde1234f")).toBe("[PAN]");
    expect(replaceIdentifiers("my PAN is ABCDE1234F.")).toBe("my PAN is [PAN].");
    expect(replaceIdentifiers("(AbCdE1234f)")).toBe("([PAN])");
  });

  it("R5.3 needs a whole ASCII word", () => {
    for (const text of ["xabcde1234f", "abcde1234fg", "1abcde1234f", "abcde1234f_", "abcde12345", "abcd1234fe"]) {
      expect(replaceIdentifiers(text), text).toBe(text);
    }
  });

  it("R5.4 replaces an IFSC code in any case", () => {
    expect(replaceIdentifiers("ABCD0123456")).toBe("[IFSC]");
    expect(replaceIdentifiers("ifsc sbin0abcdef ok")).toBe("ifsc [IFSC] ok");
  });

  it("R5.4 needs a whole ASCII word", () => {
    for (const text of ["xABCD0123456", "ABCD01234567", "ABCD012345", "ABCD1123456", "ABC0123456"]) {
      expect(replaceIdentifiers(text), text).toBe(text);
    }
  });

  it("returns empty and plain text unchanged", () => {
    expect(replaceIdentifiers("")).toBe("");
    expect(replaceIdentifiers("hello there, one minute")).toBe("hello there, one minute");
  });
});
