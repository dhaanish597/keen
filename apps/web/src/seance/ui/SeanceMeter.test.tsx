import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import { SeanceMeter } from "./SeanceMeter.tsx";
afterEach(cleanup);
const wrap = (stage: 0 | 1 | 2 | 3 | 4 | 5) => (
  <I18nProvider lang="en" showPending><SeanceMeter stage={stage} /></I18nProvider>
);
describe("SeanceMeter (seance-view R4.1)", () => {
  it("shows five lamps with the plain label first and the folklore name as a smaller secondary label", () => {
    render(wrap(3));
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(5);
    const third = items[2] as HTMLElement;
    const plain = within(third).getByText("Told to keep it secret");
    const folklore = within(third).getByText("Isolation");
    expect(plain.compareDocumentPosition(folklore) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(folklore.className).toContain("seance-small");
  });
  it("marks reached lamps in text as well as colour", () => {
    render(wrap(2));
    const items = screen.getAllByRole("listitem");
    expect(within(items[0] as HTMLElement).getByText("Reached")).toBeDefined();
    expect(within(items[1] as HTMLElement).getByText("Reached")).toBeDefined();
    expect(within(items[2] as HTMLElement).getByText("Not reached")).toBeDefined();
  });
  it("says nothing worrying has been heard at stage 0", () => {
    render(wrap(0));
    expect(screen.getByText("Nothing worrying heard yet.")).toBeDefined();
    expect(document.querySelectorAll('[aria-live], [role="status"]')).toHaveLength(0);
  });
  it("has no live region of its own: the page's Announcer speaks stage changes (R6.1)", () => {
    render(wrap(4));
    expect(document.querySelectorAll('[aria-live], [role="status"], [role="log"]')).toHaveLength(0);
  });
  it("draws the switchboard as the hero, with lamps 1 to the stage lit and the rest off", () => {
    const { container } = render(wrap(3));
    const lamps = [...container.querySelectorAll("svg [data-lamp]")].map((g) => g.getAttribute("data-lamp"));
    expect(lamps).toEqual(["lit", "lit", "lit", "off", "off"]);
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
  it("shows a pictogram for every stage, so no stage is told by colour alone", () => {
    const { container } = render(wrap(0));
    expect(container.querySelectorAll("li svg[data-stage]")).toHaveLength(5);
  });
  it("is a labelled group", () => {
    render(wrap(1));
    expect(screen.getByRole("heading", { name: "How far the call has gone" })).toBeDefined();
  });
});
