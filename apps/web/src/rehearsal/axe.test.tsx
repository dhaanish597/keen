// Structural accessibility check with axe-core. Colour contrast needs layout, which jsdom lacks; the
// Playwright + axe sweep covers it in a real browser.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider.tsx";
import RehearsalPage from "./RehearsalPage.tsx";

type Axe = { run: (node: Element, options: object) => Promise<{ violations: { id: string; nodes: unknown[] }[] }> };
const axe = createRequire(createRequire(import.meta.url).resolve("@axe-core/playwright"))("axe-core") as Axe;
afterEach(cleanup);
const RULES = { rules: { "color-contrast": { enabled: false } } };
const offline = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;

describe("axe on /rehearsal", () => {
  it.each(["en", "hi", "ta"] as const)("finds no violation at the start, while deciding and at the end, in %s", async (lang) => {
    const { container } = render(<I18nProvider lang={lang} showPending><RehearsalPage fetchFn={offline} /></I18nProvider>);
    fireEvent.click(await screen.findByRole("button", { name: /.+/ }));
    expect((await axe.run(container, RULES)).violations.map((v) => v.id)).toEqual([]);
    // The "What is this?" details is also a group; the practice choices come after it.
    const group = screen.getAllByRole("group").at(-1) as HTMLElement;
    const buttons = within(group).getAllByRole("button");
    fireEvent.click(buttons[buttons.length - 1] as HTMLElement);
    expect((await axe.run(container, RULES)).violations.map((v) => v.id)).toEqual([]);
  });
});
