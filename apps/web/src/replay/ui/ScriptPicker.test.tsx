import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import { DEMO_SCRIPTS } from "../scripts.ts";
import { ScriptPicker } from "./ScriptPicker.tsx";
afterEach(cleanup);
const scripts = [...DEMO_SCRIPTS.scripts].toSorted((a) => (a.id === "demo-digital_arrest-en-01" ? -1 : 0));
const show = (onPick = vi.fn()) => render(<I18nProvider lang="en" showPending><ScriptPicker scripts={scripts} onPick={onPick} /></I18nProvider>);
describe("ScriptPicker as Edmondson tickets", () => {
  it("draws one ticket per call with a colour band and a picto", () => {
    show();
    const tickets = document.querySelectorAll(".ticket");
    expect(tickets).toHaveLength(scripts.length);
    for (const ticket of tickets) {
      expect(ticket.getAttribute("data-tone")).not.toBeNull();
      expect(ticket.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    }
  });
  it("stamps only the first call with Start here", () => {
    show();
    const stamps = [...document.querySelectorAll(".stamp")].filter((s) => s.textContent === "Start here");
    expect(stamps).toHaveLength(1);
    expect(stamps[0]?.closest("[data-script]")?.getAttribute("data-script")).toBe(scripts[0]?.id);
  });
  it("marks a genuine call Not a scam in safe green with a tick", () => {
    show();
    const benign = document.querySelector('[data-script="demo-benign-bank_callback-en-01"]') as HTMLElement;
    expect(benign.textContent).toContain("Not a scam");
    expect(benign.closest(".ticket")?.getAttribute("data-tone")).toBe("safe");
    expect(benign.querySelector("[data-tick]")).not.toBeNull();
  });
  it("shows the language as a small plate of at least 18 px", () => {
    show();
    const first = document.querySelector("[data-script]") as HTMLElement;
    const language = first.querySelector("[data-language]") as HTMLElement;
    expect(language.textContent).toBe("Call in English");
    expect(language.className).toMatch(/text-lg|text-xl/);
  });
  it("picks the call on a click of the ticket", () => {
    const onPick = vi.fn();
    show(onPick);
    fireEvent.click(screen.getAllByRole("button")[0] as HTMLElement);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(scripts[0]);
  });
});
