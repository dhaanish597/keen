import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { GuardianPairArt } from "./guardian-pair.tsx";
afterEach(cleanup);
describe("GuardianPairArt", () => {
  it("is decoration, with one lit lamp and one cord plugged into the same jack", () => {
    const { container } = render(<GuardianPairArt />);
    expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
    expect([...container.querySelectorAll("[data-lamp]")].map((g) => g.getAttribute("data-lamp"))).toEqual(["off", "off", "lit", "off", "off"]);
    expect([...container.querySelectorAll("[data-jack][data-corded='true']")].map((g) => g.getAttribute("data-jack"))).toEqual(["3"]);
  });
});
