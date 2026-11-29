import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { GuardianStandbyArt } from "./guardian-standby.tsx";
afterEach(cleanup);
describe("GuardianStandbyArt", () => {
  it("is decoration: hidden from assistive technology", () => {
    const { container } = render(<GuardianStandbyArt />);
    expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });
  it("draws the board at rest: five lamps off, no cord plugged in, and one loose cord", () => {
    const { container } = render(<GuardianStandbyArt />);
    expect([...container.querySelectorAll("[data-lamp]")].map((g) => g.getAttribute("data-lamp"))).toEqual(["off", "off", "off", "off", "off"]);
    expect(container.querySelectorAll("[data-jack][data-corded='true']")).toHaveLength(0);
    expect(container.querySelector("svg[data-seated]")?.getAttribute("data-seated")).toBe("false");
  });
});
