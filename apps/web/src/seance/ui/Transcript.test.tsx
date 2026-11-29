import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import type { Line } from "../core/transcript.ts";
import { Transcript } from "./Transcript.tsx";
afterEach(cleanup);
const line = (n: number, text: string): Line => ({ id: `u${n}`, t: n, seq: n, text });
const wrap = (lines: readonly Line[], underline = false) => (
  <I18nProvider lang="en" showPending><Transcript lines={lines} underline={underline} /></I18nProvider>
);
function layout(el: HTMLElement, v: { scrollHeight: number; clientHeight: number; scrollTop: number }): void {
  Object.defineProperty(el, "scrollHeight", { configurable: true, value: v.scrollHeight });
  Object.defineProperty(el, "clientHeight", { configurable: true, value: v.clientHeight });
  el.scrollTop = v.scrollTop;
}
describe("Transcript (seance-view R5.1, R5.2, R5.4, R5.5)", () => {
  it("is headed 'Heard on the call' and claims no speaker", () => {
    render(wrap([line(1, "hello")]));
    expect(screen.getByRole("heading", { name: "Heard on the call" })).toBeDefined();
    expect(document.body.textContent).not.toMatch(/caller:|you:|user:/i);
  });
  it("renders lines as text nodes: markup shows literally and creates no elements", () => {
    const { container } = render(wrap([line(1, "<img src=x onerror=alert(1)>"), line(2, "<b>bold</b>")]));
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeDefined();
  });
  it("says nothing was heard when there are no lines", () => {
    render(wrap([]));
    expect(screen.getByText("Nothing heard yet.")).toBeDefined();
  });
  it("underlines an URGENCY_THREAT phrase at stage 4 with a non-colour style and a text note", () => {
    const { container } = render(wrap([line(1, "you must act now sir")], true));
    const mark = container.querySelector("mark");
    expect(mark?.textContent).toBe("act now");
    expect(mark?.className).toMatch(/underline/);
    expect(mark?.className).toMatch(/font-semibold/);
    expect(container.textContent).toContain("pushing to act fast");
  });
  it("shows no underline when the stage is below 4", () => {
    const { container } = render(wrap([line(1, "you must act now sir")], false));
    expect(container.querySelector("mark")).toBeNull();
  });
  it("the underline only wraps the phrase: the visible words are the line, unchanged", () => {
    const { container } = render(wrap([line(1, "please act now ok")], true));
    const text = container.querySelector("[data-line-text]") as HTMLElement;
    const clone = text.cloneNode(true) as HTMLElement;
    clone.querySelectorAll(".sr-only").forEach((n) => n.remove());
    expect(clone.textContent).toBe("please act now ok");
  });
  it("shows each line as a tape row with its time in the mono face", () => {
    const { container } = render(wrap([line(1, "hello"), { id: "u2", t: 75_000, seq: 2, text: "again" }]));
    const rows = [...container.querySelectorAll("li")];
    expect(rows).toHaveLength(2);
    expect(rows[1]?.querySelector(".seance-mono")?.textContent).toBe("01:15");
    expect(container.querySelector(".seance-tape")).not.toBeNull();
  });
  it("draws a redaction token as an ink bar with a hidden label, and the token text itself is not shown", () => {
    const { container } = render(wrap([line(1, "account [NUM] and [UPI] ok")]));
    const bars = [...container.querySelectorAll(".seance-redaction")];
    expect(bars.map((b) => b.getAttribute("data-token"))).toEqual(["[NUM]", "[UPI]"]);
    expect(bars[0]?.querySelector(".sr-only")?.textContent).toBe("hidden");
    expect(container.textContent).not.toContain("[NUM]");
    expect(container.querySelector("[data-line-text]")?.textContent).toBe("account hidden and hidden ok");
  });
  it("underlines the pressure phrase in rust and keeps a token in the same line as a bar", () => {
    const { container } = render(wrap([line(1, "send [NUM] you must act now")], true));
    expect(container.querySelector("mark")?.className).toContain("decoration-rust");
    expect(container.querySelectorAll(".seance-redaction")).toHaveLength(1);
  });
  it("follows new lines at the bottom, and offers 'Jump to latest' when scrolled up", () => {
    const { rerender } = render(wrap([line(1, "a")]));
    const log = screen.getByRole("region", { name: "Heard on the call" });
    layout(log, { scrollHeight: 1000, clientHeight: 200, scrollTop: 800 });
    fireEvent.scroll(log);
    expect(screen.queryByRole("button", { name: "Jump to latest" })).toBeNull();
    rerender(wrap([line(1, "a"), line(2, "b")]));
    expect(log.scrollTop).toBe(1000);
    layout(log, { scrollHeight: 1000, clientHeight: 200, scrollTop: 100 });
    fireEvent.scroll(log);
    rerender(wrap([line(1, "a"), line(2, "b"), line(3, "c")]));
    expect(log.scrollTop).toBe(100);
    const button = screen.getByRole("button", { name: "Jump to latest" });
    expect(button.style.minHeight).toBe("56px");
    act(() => { fireEvent.click(button); });
    expect(log.scrollTop).toBe(1000);
    expect(screen.queryByRole("button", { name: "Jump to latest" })).toBeNull();
  });
  it("the scrolling region can be reached with the keyboard", () => {
    render(wrap([line(1, "a")]));
    expect(screen.getByRole("region", { name: "Heard on the call" }).getAttribute("tabindex")).toBe("0");
  });
});
