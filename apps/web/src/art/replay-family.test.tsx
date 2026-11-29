import type { DemoScript } from "@keen/engine";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FamilyPicto, familyBand, type ScriptFamily } from "./replay-family.tsx";
afterEach(cleanup);
const FAMILIES: readonly DemoScript["family"][] = [
  "digital_arrest", "courier_customs", "bank_kyc", "investment_group", "electricity", "relative_emergency", "tech_support", "job_task", "benign",
];
describe("replay family art", () => {
  it.each(FAMILIES)("draws a decorative picto for %s", (family: ScriptFamily) => {
    const { container } = render(<FamilyPicto family={family} />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("role")).toBeNull();
  });
  it("gives a genuine call the safe green band and a scam another colour", () => {
    expect(familyBand("benign")).toBe("safe");
    for (const family of FAMILIES.filter((f) => f !== "benign")) expect(familyBand(family)).not.toBe("safe");
  });
});
