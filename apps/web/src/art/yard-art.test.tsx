import { FAMILY_OR_UNKNOWN } from "@keen/engine";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FamilyGlyph, FamilyRoundel } from "./yard-family.tsx";
import { TicketRack } from "./yard-rack.tsx";
import { TrailStrip } from "./yard-trail.tsx";

afterEach(cleanup);

describe("Graveyard art (lane Y)", () => {
  it("draws a pictogram for every family and for unknown, decorative unless titled", () => {
    for (const family of FAMILY_OR_UNKNOWN) {
      const { container, unmount } = render(<FamilyGlyph family={family} />);
      const svg = container.querySelector("svg") as SVGElement;
      expect(svg.getAttribute("data-family")).toBe(family);
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(svg.querySelectorAll("path, rect, circle").length).toBeGreaterThan(1);
      unmount();
    }
    const { getByRole } = render(<FamilyGlyph family="bank_kyc" title="Bank KYC" />);
    expect(getByRole("img", { name: "Bank KYC" })).toBeDefined();
  });
  it("puts the roundel in a stage tone and hides it from assistive technology", () => {
    const { container } = render(<FamilyRoundel family="job_task" tone="amber" />);
    const roundel = container.firstElementChild as HTMLElement;
    expect(roundel.getAttribute("aria-hidden")).toBe("true");
    expect(roundel.style.boxShadow).toContain("var(--color-amber)");
  });
  it("fills the rack's slots, clamped to the six it has", () => {
    const filled = (n: number) => render(<TicketRack filled={n} />).container.querySelector("svg")?.getAttribute("data-filled");
    expect(filled(0)).toBe("0");
    cleanup();
    expect(filled(3)).toBe("3");
    cleanup();
    expect(filled(99)).toBe("6");
    cleanup();
    expect(filled(-4)).toBe("0");
    cleanup();
    expect(filled(Number.NaN)).toBe("0");
  });
  it("numbers the stages in the order they appeared and leaves unseen stages empty", () => {
    const { container } = render(<TrailStrip trail={[4, 1, 5]} />);
    const cells = [...container.querySelectorAll("[data-trail] > span")].map((c) => c.textContent);
    expect(cells).toEqual(["2", "", "", "1", "3"]);
    expect(container.querySelectorAll("svg[data-stage]")).toHaveLength(3);
  });
});
