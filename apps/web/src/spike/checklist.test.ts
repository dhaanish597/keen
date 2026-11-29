import { describe, expect, it } from "vitest";
import { CHECKLIST_ITEMS, EMPTY_CHECKLIST, parseChecklist } from "./checklist.ts";

describe("parseChecklist", () => {
  it("returns the empty checklist for missing or broken storage", () => {
    expect(parseChecklist(null)).toEqual(EMPTY_CHECKLIST);
    expect(parseChecklist("not json")).toEqual(EMPTY_CHECKLIST);
    expect(parseChecklist("[1,2]")).toEqual(EMPTY_CHECKLIST);
  });
  it("keeps boolean ticks and ignores unknown keys and wrong types", () => {
    const raw = JSON.stringify({ recognisable: true, fiveMinutes: "yes", extra: true });
    const parsed = parseChecklist(raw);
    expect(parsed.recognisable).toBe(true);
    expect(parsed.fiveMinutes).toBe(false);
    expect("extra" in parsed).toBe(false);
  });
  it("has the four items the owner asked for", () => {
    expect(CHECKLIST_ITEMS.map((item) => item.label)).toEqual([
      "Recognisable text en / hi / ta",
      "Ran 5 minutes with auto-restart",
      "Far end heard the cut-in clearly",
      "Self-echo with pause ON: none",
    ]);
  });
});
