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
    expect(folklore.className).toMatch(/text-(sm|base)/);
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
    expect(screen.getByRole("status").textContent).toBe("");
  });
  it("announces each stage change once in a polite live region", () => {
    const { rerender } = render(wrap(1));
    const region = screen.getByRole("status");
    expect(region.getAttribute("aria-live")).toBe("polite");
    expect(region.textContent).toBe("Stage 1 of 5: Claiming to be an official");
    rerender(wrap(1));
    expect(region.textContent).toBe("Stage 1 of 5: Claiming to be an official");
    rerender(wrap(4));
    expect(region.textContent).toBe("Stage 4 of 5: Pushed to act fast");
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });
  it("is a labelled group", () => {
    render(wrap(1));
    expect(screen.getByRole("heading", { name: "How far the call has gone" })).toBeDefined();
  });
});
