import { describe, expect, it } from "vitest";
import type { Lang } from "@keen/engine";
import { createT, interpolate, placeholdersOf, type Bundle } from "./t.ts";

const BUNDLE: Bundle = {
  en: { "a.hello": "Hello {name}", "a.plain": "Plain", "a.only_en": "Only English", "a.two": "{n} of {total}" },
  hi: { "a.hello": "नमस्ते {name}", "a.plain": "सादा", "a.two": "{total} में से {n}" },
  ta: { "a.hello": "வணக்கம் {name}", "a.plain": "எளிய", "a.two": "{total} இல் {n}" },
};
const none = new Set<string>();
const make = (lang: Lang, pending: ReadonlySet<string> = none, showPending = true) =>
  createT({ lang, bundle: BUNDLE, pending, showPending });

describe("interpolate and placeholdersOf", () => {
  it("fills named placeholders", () => {
    expect(interpolate("Hi {name}, {n} left", { name: "Amma", n: 3 })).toBe("Hi Amma, 3 left");
  });
  it("fills a repeated placeholder everywhere", () => {
    expect(interpolate("{x}-{x}", { x: "a" })).toBe("a-a");
  });
  it("leaves a placeholder without a value visible instead of throwing", () => {
    expect(interpolate("Hi {name}", {})).toBe("Hi {name}");
  });
  it("does not treat a replacement value as a template", () => {
    expect(interpolate("{a} {b}", { a: "{b}", b: "x" })).toBe("{b} x");
  });
  it("lists the distinct placeholder names, sorted", () => {
    expect(placeholdersOf("{b} and {a} and {b}")).toEqual(["a", "b"]);
    expect(placeholdersOf("none")).toEqual([]);
  });
});

describe("createT", () => {
  it("returns the string in the chosen language", () => {
    expect(make("hi")("a.plain")).toBe("सादा");
  });
  it("falls back to English when the key is missing in that language", () => {
    expect(make("ta")("a.only_en")).toBe("Only English");
  });
  it("fills placeholders in every language", () => {
    expect(make("hi")("a.hello", { name: "माँ" })).toBe("नमस्ते माँ");
    expect(make("en")("a.two", { n: 2, total: 5 })).toBe("2 of 5");
  });
  it("returns the key when no language has it, never throwing", () => {
    expect(make("en")("a.missing")).toBe("a.missing");
  });
  it("uses English for a pending string when pending strings are hidden", () => {
    const t = make("hi", new Set(["hi.a.plain"]), false);
    expect(t("a.plain")).toBe("Plain");
    expect(t("a.hello", { name: "x" })).toBe("नमस्ते x");
  });
  it("shows a pending string when pending strings are allowed", () => {
    expect(make("hi", new Set(["hi.a.plain"]), true)("a.plain")).toBe("सादा");
  });
  it("never treats an English key as pending", () => {
    expect(make("en", new Set(["en.a.plain"]), false)("a.plain")).toBe("Plain");
  });
});
