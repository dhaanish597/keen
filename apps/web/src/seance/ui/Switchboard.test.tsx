import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import type { Jack } from "../core/seance-state.ts";
import { Switchboard } from "./Switchboard.tsx";
afterEach(cleanup);
const jacks: readonly Jack[] = [
  { gid: "telegramguar", channel: "telegram", joined: false, self: false },
  { gid: "selfguardian", channel: "seance", joined: true, self: true },
  { gid: "otherguardia", channel: "seance", joined: false, self: false },
];
const show = (over: Partial<Parameters<typeof Switchboard>[0]> = {}) =>
  render(<I18nProvider lang="en" showPending><Switchboard jacks={jacks} ring={null} still={false} {...over} /></I18nProvider>);
describe("Switchboard (seance-view R6.1, R6.2)", () => {
  it("shows one jack per guardian, labelled by channel, with the receiving guardian marked 'You'", () => {
    show();
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(within(items[0] as HTMLElement).getByText("Telegram")).toBeDefined();
    expect(within(items[1] as HTMLElement).getByText("Browser")).toBeDefined();
    expect(within(items[1] as HTMLElement).getByText("You")).toBeDefined();
    expect(within(items[2] as HTMLElement).queryByText("You")).toBeNull();
  });
  it("writes each state as text, not only as a lit lamp", () => {
    show();
    const items = screen.getAllByRole("listitem");
    expect(within(items[0] as HTMLElement).getByText("Gets a message")).toBeDefined();
    expect(within(items[1] as HTMLElement).getByText("On the line")).toBeDefined();
    expect(within(items[2] as HTMLElement).getByText("Not here yet")).toBeDefined();
  });
  it("seats a cord only for a guardian with a page open, and plugs it in unless motion is off", () => {
    const { container, rerender } = show();
    expect(container.querySelectorAll("[data-cord]")).toHaveLength(1);
    expect(container.querySelector("[data-cord]")?.className).toContain("seance-cord-plug");
    rerender(<I18nProvider lang="en" showPending><Switchboard jacks={jacks} ring={null} still /></I18nProvider>);
    expect(container.querySelectorAll("[data-cord]")).toHaveLength(1);
    expect(container.querySelector("[data-cord]")?.className).not.toContain("seance-cord-plug");
  });
  it("rings the jacks of seance guardians who have not joined, only while the ring is on", () => {
    const { container, rerender } = show({ ring: { hz: 0.5, cycles: 4 } });
    const ringing = [...container.querySelectorAll("[data-ringing]")];
    expect(ringing).toHaveLength(1);
    expect((ringing[0] as HTMLElement).style.animationDuration).toBe("2s");
    expect((ringing[0] as HTMLElement).style.animationIterationCount).toBe("4");
    rerender(<I18nProvider lang="en" showPending><Switchboard jacks={jacks} ring={null} still={false} /></I18nProvider>);
    expect(container.querySelectorAll("[data-ringing]")).toHaveLength(0);
  });
  it("draws a jack lamp and a cord for every guardian: lit and seated only when a page is open, a loose cord otherwise", () => {
    const { container } = show({ ring: { hz: 0.5, cycles: 4 } });
    const items = [...container.querySelectorAll("li")];
    expect(items.map((li) => li.querySelector("svg[data-state]")?.getAttribute("data-state"))).toEqual(["off", "lit", "ringing"]);
    expect(items.map((li) => li.querySelector("svg[data-seated]")?.getAttribute("data-seated"))).toEqual(["false", "true", "false"]);
  });
  it("shows at most five jacks", () => {
    const many = Array.from({ length: 7 }, (_, i): Jack => ({ gid: `guardian${i}xxx`, channel: "seance", joined: false, self: false }));
    show({ jacks: many });
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });
  it("renders nothing when the family list is empty", () => {
    const { container } = show({ jacks: [] });
    expect(container.textContent).toBe("");
  });
});
