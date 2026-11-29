import { describe, expect, it } from "vitest";
import { matchUtterance, matchWindow } from "../../src/matcher.ts";
import { SIGNAL_LIMITS, type Utterance } from "../../src/signals.ts";
import { FIXTURE_CONFIG as config, FIXTURE_PHRASES } from "./fixtures/lexicon.ts";

function utterance(text: string, id = "u1"): Utterance {
  return { id, t: 0, text };
}

function typesOf(text: string): string[] {
  return matchUtterance(utterance(text), config).map((s) => s.type);
}

describe("matchUtterance: phrases in every language list (R3.3)", () => {
  it.each([
    ["en", FIXTURE_PHRASES.ISOLATION_DEMAND.en[0]],
    ["hi", FIXTURE_PHRASES.ISOLATION_DEMAND.hi[0]],
    ["ta", FIXTURE_PHRASES.ISOLATION_DEMAND.ta[0]],
    ["hinglish", FIXTURE_PHRASES.ISOLATION_DEMAND.hinglish[0]],
    ["tanglish", FIXTURE_PHRASES.ISOLATION_DEMAND.tanglish[0]],
  ])("finds the %s phrase", (_list, phrase) => {
    const signals = matchUtterance(utterance(`ji ${phrase} ok`), config);
    expect(signals.map((s) => s.type)).toEqual(["ISOLATION_DEMAND"]);
    expect(signals[0]?.evidence).toBe(phrase);
  });

  it("matches spelling variants and any case", () => {
    expect(typesOf("PAISAA BHEJO")).toEqual(["PAYMENT_DEMAND"]);
    expect(typesOf("Safe  Account")).toEqual(["PAYMENT_DEMAND"]);
    expect(typesOf("पाँच किसी को मत बताना")).toEqual(["ISOLATION_DEMAND"]);
  });

  it("needs the phrase tokens to be contiguous and in order", () => {
    expect(typesOf("do not really tell anyone")).toEqual([]);
    expect(typesOf("anyone tell not do")).toEqual([]);
  });

  it("matches whole tokens only", () => {
    expect(typesOf("hotpot")).toEqual([]);
    expect(typesOf("spinning otpx")).toEqual([]);
  });

  it("finds nothing in empty or unrelated text", () => {
    expect(typesOf("")).toEqual([]);
    expect(typesOf("good morning how are you")).toEqual([]);
  });
});

describe("matchUtterance: signal fields and evidence (R3.4)", () => {
  it("sets source, confidence and utterance id", () => {
    const [signal] = matchUtterance(utterance("share the safe account", "abc"), config);
    expect(signal).toEqual({
      type: "PAYMENT_DEMAND",
      confidence: config.weights.lexiconConfidence,
      source: "lexicon",
      evidence: "safe account",
      utteranceId: "abc",
    });
  });

  it("quotes the original text verbatim, case and spacing included", () => {
    const text = "Please DO  NOT tell anyone, okay";
    const [signal] = matchUtterance(utterance(text), config);
    expect(signal?.evidence).toBe("DO  NOT tell anyone");
    expect(text.includes(signal?.evidence ?? "?")).toBe(true);
  });

  it("cuts evidence to its first 200 characters", () => {
    const text = `x paisaa${"a".repeat(400)} bhejo y`;
    const [signal] = matchUtterance(utterance(text), config);
    const full = text.slice(2, text.indexOf(" y"));
    expect(full.length).toBeGreaterThan(SIGNAL_LIMITS.maxEvidence);
    expect(signal?.evidence).toBe(full.slice(0, SIGNAL_LIMITS.maxEvidence));
    expect(signal?.evidence.length).toBe(SIGNAL_LIMITS.maxEvidence);
  });
});

describe("matchUtterance: one signal per type (R3.5)", () => {
  it("emits the earliest match of a type", () => {
    const signals = matchUtterance(utterance("safe account first, then paisa bhejo"), config);
    expect(signals).toHaveLength(1);
    expect(signals[0]?.evidence).toBe("safe account");
  });

  it("prefers the earlier of two overlapping matches of one type", () => {
    const signals = matchUtterance(utterance("read me the otp"), config);
    expect(signals).toHaveLength(1);
    expect(signals[0]?.evidence).toBe("read me the otp");
  });

  it("prefers the longest on a tie of start position", () => {
    const signals = matchUtterance(utterance("do it right now or else"), config);
    expect(signals.map((s) => s.evidence)).toEqual(["right now or else"]);
  });

  it("emits one signal for each different type", () => {
    const signals = matchUtterance(
      utterance("cyber crime branch says safe account right now"),
      config,
    );
    expect(signals.map((s) => s.type)).toEqual(["AUTHORITY_CLAIM", "URGENCY_THREAT", "PAYMENT_DEMAND"]);
  });
});

describe("matchWindow", () => {
  it("matches each utterance and keeps window order", () => {
    const window = [
      utterance("hello", "a"),
      utterance("tell me otp", "b"),
      utterance("safe account", "c"),
      utterance("safe account again", "d"),
    ];
    const signals = matchWindow(window, config);
    expect(signals.map((s) => [s.utteranceId, s.type])).toEqual([
      ["b", "CREDENTIAL_REQUEST"],
      ["c", "PAYMENT_DEMAND"],
      ["d", "PAYMENT_DEMAND"],
    ]);
  });

  it("returns nothing for an empty window and does not mutate input", () => {
    expect(matchWindow([], config)).toEqual([]);
    const window = [utterance("safe account")];
    const copy = JSON.stringify(window);
    matchWindow(window, config);
    expect(JSON.stringify(window)).toBe(copy);
  });
});
