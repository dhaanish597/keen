import { EXPLANATION_KEYS, FAMILY_OR_UNKNOWN, type TombstoneSubmit } from "@keen/engine";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import { Tombstone } from "./Tombstone.tsx";

afterEach(cleanup);
const view = (over: Partial<TombstoneSubmit> = {}): Pick<TombstoneSubmit, "family" | "maxStage" | "trail" | "explanation" | "day" | "source"> => ({
  family: "bank_kyc", maxStage: 5, trail: [1, 3, 5], explanation: ["explain.combo.authority_payment", "explain.signal.payment_demand"],
  day: "2026-11-29", source: "live", ...over,
});

describe("Tombstone card (replay-graveyard 10.2)", () => {
  it("is an article named by the family, with the furthest stage in plain words", () => {
    render(<Tombstone tombstone={view()} />);
    const card = screen.getByRole("article", { name: "Bank KYC" });
    expect(within(card).getByRole("heading", { level: 2, name: "Bank KYC" })).toBeDefined();
    expect(within(card).getByText("Stage 5: Asking for money or codes")).toBeDefined();
  });
  it("shows five lamps as text: the order a stage first appeared, and not seen for the rest", () => {
    render(<Tombstone tombstone={view({ trail: [1, 3, 5] })} />);
    const lamps = screen.getAllByRole("listitem").filter((li) => li.closest("ol") !== null);
    expect(lamps).toHaveLength(5);
    expect(lamps.map((li) => li.textContent)).toEqual([
      expect.stringContaining("Claiming to be an official. Step 1."),
      expect.stringContaining("Making accusations. Not seen."),
      expect.stringContaining("Told to keep it secret. Step 2."),
      expect.stringContaining("Pushed to act fast. Not seen."),
      expect.stringContaining("Asking for money or codes. Step 3."),
    ]);
  });
  it("numbers stages in the order they happened, not the order of their stage number", () => {
    render(<Tombstone tombstone={view({ trail: [4, 1, 3, 5], maxStage: 5 })} />);
    const lamps = screen.getAllByRole("listitem").filter((li) => li.closest("ol") !== null).map((li) => li.textContent ?? "");
    expect(lamps[3]).toContain("Step 1.");
    expect(lamps[0]).toContain("Step 2.");
    expect(lamps[2]).toContain("Step 3.");
    expect(lamps[4]).toContain("Step 4.");
  });
  it("never relies on colour alone: every lamp's state is in its text, and the list has a label", () => {
    render(<Tombstone tombstone={view()} />);
    expect(screen.getByRole("list", { name: "How the script unfolded" })).toBeDefined();
    for (const li of screen.getAllByRole("listitem").filter((l) => l.closest("ol") !== null)) expect(li.textContent).toMatch(/Step \d|Not seen/);
  });
  it("lists each explanation as a sentence, in order, and never shows a raw key", () => {
    render(<Tombstone tombstone={view()} />);
    const lines = screen.getAllByRole("listitem").filter((li) => li.closest("ul") !== null).map((li) => li.textContent);
    expect(lines).toEqual(["Someone who claimed to be an official asked for money.", "The caller asked for money."]);
    expect(document.body.textContent).not.toMatch(/explain\.|graveyard\.|stage\.\d/);
  });
  it("renders every explanation key and every family with real words", () => {
    for (const key of EXPLANATION_KEYS) {
      const { unmount } = render(<Tombstone tombstone={view({ explanation: [key] })} />);
      expect(document.body.textContent).not.toMatch(/graveyard\./);
      unmount();
    }
    for (const family of FAMILY_OR_UNKNOWN) {
      const { unmount } = render(<Tombstone tombstone={view({ family })} />);
      expect(screen.getByRole("heading", { level: 2 }).textContent).not.toMatch(/graveyard\./);
      unmount();
    }
  });
  it("shows the day in a time element in the mono font", () => {
    render(<Tombstone tombstone={view()} />);
    const time = screen.getByText("2026-11-29");
    expect(time.tagName).toBe("TIME");
    expect(time.getAttribute("datetime")).toBe("2026-11-29");
    expect(time.className).toContain("font-mono");
    expect(screen.getByText("Caught on")).toBeDefined();
  });
  it("says From a Replay for a replay and nothing for a live call", () => {
    const { rerender } = render(<Tombstone tombstone={view({ source: "replay" })} />);
    expect(screen.getByText("From a Replay")).toBeDefined();
    rerender(<Tombstone tombstone={view({ source: "live" })} />);
    expect(screen.queryByText("From a Replay")).toBeNull();
  });
  it("is a card ticket with a colour band for the furthest stage, and a BURIED stamp", () => {
    render(<Tombstone tombstone={view()} />);
    const ticket = screen.getByRole("article").querySelector(".ticket") as HTMLElement;
    expect(ticket.getAttribute("data-tone")).toBe("danger");
    expect(screen.getByText("Buried").className).toContain("stamp");
  });
  it("leaves the stamp off the preview of a card that is not buried yet", () => {
    render(<Tombstone tombstone={view()} stamp={false} />);
    expect(screen.queryByText("Buried")).toBeNull();
  });
  it("draws the order of the stages as a strip, and keeps the full list and explanations behind More", () => {
    render(<Tombstone tombstone={view({ trail: [1, 3, 5] })} />);
    const strip = screen.getByRole("article").querySelector("[data-trail]") as HTMLElement;
    expect(strip.getAttribute("data-trail")).toBe("1,3,5");
    expect(strip.getAttribute("aria-hidden")).toBe("true");
    const more = screen.getByText("More");
    expect(more.tagName).toBe("SUMMARY");
    expect(more.closest("details")?.querySelector("ol")).not.toBeNull();
  });
  it("reads in the viewer's language, from keys alone", () => {
    render(<I18nProvider lang="hi" showPending><Tombstone tombstone={view({ source: "replay" })} /></I18nProvider>);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("बैंक केवाईसी");
    expect(screen.getByText("रीप्ले से")).toBeDefined();
    cleanup();
    render(<I18nProvider lang="ta" showPending><Tombstone tombstone={view()} /></I18nProvider>);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("வங்கி கேஒய்சி");
  });
  it("shows only what the view holds: no id, no language code, no free text", () => {
    render(<Tombstone tombstone={view()} />);
    expect(document.body.textContent).not.toMatch(/\bid\b|row0/i);
  });
});
