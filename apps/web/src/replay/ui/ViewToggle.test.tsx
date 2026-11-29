import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import { ViewToggle } from "./ViewToggle.tsx";
afterEach(cleanup);
describe("ViewToggle", () => {
  it("is two real buttons with aria-pressed, in a labelled group", () => {
    const onChange = vi.fn();
    render(<I18nProvider lang="en" showPending><ViewToggle view="station" onChange={onChange} /></I18nProvider>);
    expect(screen.getByRole("group", { name: "Choose a view" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Station" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Family" }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Family" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("family");
  });
});
