import { describe, expect, it } from "vitest";
import { REDACTION_CONFIG } from "../../src/redaction/config.ts";
import { classifyRun, groupRuns, luhnValid } from "../../src/redaction/runs.ts";
import { scanUnits } from "../../src/redaction/units.ts";

function runs(text: string) {
  return groupRuns(text, scanUnits(text, REDACTION_CONFIG));
}

function classes(text: string): (string | null)[] {
  return runs(text).map((run) => classifyRun(run, REDACTION_CONFIG));
}

const VISA = "4111111111111111";

// Appends the Luhn check digit, so the result is Luhn-valid.
function withCheckDigit(prefix: string): string {
  for (let check = 0; check <= 9; check += 1) {
    if (luhnValid(`${prefix}${check}`)) return `${prefix}${check}`;
  }
  throw new Error("no check digit");
}

describe("groupRuns", () => {
  it("R3.1 joins adjacent units and units split by separator characters", () => {
    const found = runs("12-34 56");
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ start: 0, end: 8, digits: "123456" });
  });

  it("R3.1 joins across every separator character", () => {
    for (const sep of [" ", "-", "–", "—", ".", ",", "(", ")", "+", "/", "\t", "\u00a0", " - ", ") ("]) {
      expect(runs(`123${sep}456`), JSON.stringify(sep)).toHaveLength(1);
    }
  });

  it("R3.6 breaks a run at ! and at letters", () => {
    expect(runs("123!456")).toHaveLength(2);
    expect(runs("123a456")).toHaveLength(2);
    expect(runs("123 x 456")).toHaveLength(2);
    expect(runs("123:456")).toHaveLength(2);
    expect(runs("123।456")).toHaveLength(2);
  });

  it("R3.3 measures a run that mixes ASCII, native digits and words", () => {
    const found = runs("nine ८ 7 ௬ five double 4");
    expect(found).toHaveLength(1);
    expect(found[0]?.digits).toBe("9876544");
  });

  it("R2.5 ends a run at a hundred, thousand, lakh or crore word", () => {
    expect(runs("12 hundred 34")).toHaveLength(2);
    expect(runs("5 lakh 5")).toHaveLength(2);
    expect(runs("९ ௱ ८")).toHaveLength(2);
  });

  it("returns no runs for text without units", () => {
    expect(runs("")).toEqual([]);
    expect(runs("hello there")).toEqual([]);
  });

  it("keeps the units of each run", () => {
    const found = runs("ninety eight 7");
    expect(found[0]?.units.map((unit) => unit.digits)).toEqual(["98", "7"]);
  });
});

describe("classifyRun", () => {
  it("R3.2 leaves a run of length 5 alone", () => {
    expect(classes("12345")).toEqual([null]);
    expect(classes("ninety eight ninety eight seven")).toEqual([null]);
  });

  it("R3.1 turns a run of length 6 into [NUM]", () => {
    expect(classes("123456")).toEqual(["[NUM]"]);
    expect(classes("nine eight seven six five four")).toEqual(["[NUM]"]);
    expect(classes("double nine eight seven six five")).toEqual(["[NUM]"]);
  });

  it("R4.1 turns a Luhn-valid run of 13 to 19 digits into [CARD]", () => {
    expect(classes(VISA)).toEqual(["[CARD]"]);
    expect(classes("4111 1111 1111 1111")).toEqual(["[CARD]"]);
    expect(classes("4111-1111-1111-1111")).toEqual(["[CARD]"]);
    expect(classes("4222222222222")).toEqual(["[CARD]"]); // 13 digits
    expect(classes(withCheckDigit("411111111111111111"))).toEqual(["[CARD]"]); // 19 digits
  });

  it("R4.1 reads the digits a run denotes, in any script or spoken form", () => {
    expect(classes("४१११ १११११ १११ ११११")).toEqual(["[CARD]"]);
    const spoken = "four one one one one one one one one one one one one one one one";
    expect(spoken.split(" ")).toHaveLength(16);
    expect(classes(spoken)).toEqual(["[CARD]"]);
    const compound = `forty ${Array(15).fill("one").join(" ")}`; // "41" then 14 ones
    expect(classes(compound)).toEqual(["[CARD]"]);
  });

  it("R4.2 turns a non-Luhn run of 16 digits into [NUM]", () => {
    expect(classes("4111111111111112")).toEqual(["[NUM]"]);
  });

  it("R4.1 uses [NUM] for a Luhn-valid run outside 13 to 19 digits", () => {
    const twelve = withCheckDigit("41111111111");
    expect(twelve).toHaveLength(12);
    expect(classes(twelve)).toEqual(["[NUM]"]);
    const twenty = withCheckDigit("4111111111111111111");
    expect(twenty).toHaveLength(20);
    expect(classes(twenty)).toEqual(["[NUM]"]);
  });
});

describe("luhnValid", () => {
  it("accepts known valid numbers and rejects altered ones", () => {
    expect(luhnValid(VISA)).toBe(true);
    expect(luhnValid("79927398713")).toBe(true);
    expect(luhnValid("79927398710")).toBe(false);
    expect(luhnValid("4111111111111112")).toBe(false);
  });

  it("rejects the empty string", () => {
    expect(luhnValid("")).toBe(false);
  });
});
