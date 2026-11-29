import { describe, expect, it } from "vitest";
import { t } from "../../../src/telegram/strings.ts";
describe("t (R11.3)", () => {
  it("fills named placeholders in one pass", () => {
    expect(t("en", "taar.telegram.unpaired", { nickname: "Amma" })).toBe("You will no longer get taar about Amma.");
    expect(t("en", "taar.telegram.unpaired", { nickname: "{nickname}" })).toBe("You will no longer get taar about {nickname}.");
  });
  it("uses the language's own string, and leaves unknown placeholders alone", () => {
    expect(t("hi", "taar.telegram.unpaired", { nickname: "अम्मा" })).toContain("अम्मा");
    expect(t("ta", "taar.telegram.unpaired")).toContain("{nickname}");
  });
});
