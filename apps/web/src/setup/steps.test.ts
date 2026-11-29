import { describe, expect, it } from "vitest";
import { ASKING_STEPS, SETUP_STEPS, nextStep, setupStepFromSearch } from "./steps.ts";

describe("setup steps", () => {
  it("run language, who it is for, nickname, record, secret word, then done", () => {
    expect(SETUP_STEPS).toEqual(["language", "for_whom", "nickname", "record", "secret", "done"]);
    expect(ASKING_STEPS).toBe(5);
  });
  it("nextStep moves forward and stays on done", () => {
    expect(nextStep("language")).toBe("for_whom");
    expect(nextStep("nickname")).toBe("record");
    expect(nextStep("record")).toBe("secret");
    expect(nextStep("secret")).toBe("done");
    expect(nextStep("done")).toBe("done");
  });
  it("reads ?step= and ignores anything else", () => {
    expect(setupStepFromSearch("?step=nickname")).toBe("nickname");
    expect(setupStepFromSearch("?step=nope")).toBeUndefined();
    expect(setupStepFromSearch("")).toBeUndefined();
  });
});
