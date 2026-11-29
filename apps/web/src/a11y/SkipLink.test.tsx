// calm-accessibility 2.3 · R4.5: the skip link is first in tab order and moves focus to main.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider.tsx";
import { SkipLink } from "./SkipLink.tsx";
afterEach(cleanup);
describe("SkipLink", () => {
  it("is the first focusable element and points at main", () => {
    render(<I18nProvider lang="en"><SkipLink /><button type="button">x</button><main><h1>Page</h1></main></I18nProvider>);
    const link = screen.getByRole("link", { name: "Skip to main content" });
    expect(document.body.querySelector("a, button")).toBe(link);
    expect(link.getAttribute("href")).toBe("#main");
  });
  it("moves focus to the main element when activated", () => {
    render(<I18nProvider lang="en"><SkipLink /><main><h1>Page</h1></main></I18nProvider>);
    screen.getByRole("link", { name: "Skip to main content" }).click();
    expect(document.activeElement).toBe(screen.getByRole("main"));
    expect(screen.getByRole("main").getAttribute("tabindex")).toBe("-1");
  });
  it("does nothing, and does not throw, when the screen has no main", () => {
    render(<I18nProvider lang="en"><SkipLink /><p>no main</p></I18nProvider>);
    expect(() => screen.getByRole("link", { name: "Skip to main content" }).click()).not.toThrow();
  });
  it("gives main the id the link points at, also when the route draws main later", async () => {
    const view = render(<I18nProvider lang="en"><SkipLink /><div id="slot" /></I18nProvider>);
    expect(document.getElementById("main")).toBeNull();
    const main = document.createElement("main");
    document.getElementById("slot")?.appendChild(main);
    await new Promise((r) => setTimeout(r, 20));
    expect(main.id).toBe("main");
    view.unmount();
  });
});
