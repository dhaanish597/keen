import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import { HelpFooter } from "./HelpFooter.tsx";

afterEach(cleanup);

describe("HelpFooter (safety-privacy: point to official help)", () => {
  it("links 1930 as a phone call, names the portal and the bank advice", () => {
    render(<HelpFooter />);
    const call = screen.getByRole("link", { name: /1930/ });
    expect(call.getAttribute("href")).toBe("tel:1930");
    const portal = screen.getByRole("link", { name: /cybercrime\.gov\.in/ });
    expect(portal.getAttribute("href")).toBe("https://cybercrime.gov.in");
    expect(portal.getAttribute("rel")).toContain("noopener");
    expect(screen.getByText("Call your bank on the number printed on your card.")).toBeDefined();
  });
  it("is a labelled landmark and gives every link a 64 px touch target", () => {
    render(<HelpFooter />);
    expect(screen.getByRole("contentinfo")).toBeDefined();
    for (const link of screen.getAllByRole("link")) expect(link.style.minHeight).toBe("64px");
  });
  it("speaks the chosen language", () => {
    render(
      <I18nProvider lang="hi" showPending>
        <HelpFooter />
      </I18nProvider>,
    );
    expect(screen.getByRole("link", { name: /1930/ }).textContent).toContain("साइबर");
  });
  it("gives each of the three help items a pictogram plate", () => {
    const { container } = render(<HelpFooter />);
    const plates = container.querySelectorAll("footer .plate");
    expect(plates).toHaveLength(3);
    for (const plate of plates) {
      expect(plate.querySelector("svg[aria-hidden='true']")).not.toBeNull();
      expect(parseInt((plate as HTMLElement).style.minHeight, 10)).toBeGreaterThanOrEqual(56);
    }
  });
  it("is compact: 1930 on its own row, the portal and the bank advice side by side", () => {
    const { container } = render(<HelpFooter />);
    expect(container.querySelectorAll("footer > .plate")).toHaveLength(1);
    expect(container.querySelectorAll("footer > div.grid-cols-2 > .plate")).toHaveLength(2);
    expect(screen.getByText("Call 1930")).toBeDefined();
  });
  it("lets the portal address wrap at the dot, never inside a word", () => {
    const { container } = render(<HelpFooter />);
    expect(container.querySelector("wbr")).not.toBeNull();
    expect(container.textContent).toContain("cybercrime.gov.in");
  });
});
