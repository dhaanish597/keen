import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Announcer } from "../a11y/Announcer.tsx";
import { GhostFileSchema } from "./ghosts.ts";
import RehearsalPage from "./RehearsalPage.tsx";
afterEach(cleanup);
const lines = [
  { speaker: "caller", text: "one hello" }, { speaker: "user", text: "u" }, { speaker: "caller", text: "one pressure" },
  { speaker: "user", text: "u" }, { speaker: "caller", text: "one money" }, { speaker: "caller", text: "one goodbye" },
];
const FILE = GhostFileSchema.parse({
  version: 1, source: "train", defaults: { en: "g-en-01" },
  ghosts: [{ id: "g-en-01", family: "digital_arrest", lang: "en", script: "latin", turns: lines, marks: [{ turn: 0, stage: 1 }, { turn: 2, stage: 4 }, { turn: 4, stage: 5 }] }],
});
const offline = vi.fn(async () => { throw new Error("offline"); }) as unknown as typeof fetch;
const page = () => render(<><Announcer /><RehearsalPage fetchFn={offline} file={FILE} /></>);
const group = () => within(screen.getByRole("group", { name: "What will you do?" }));
const start = async () => fireEvent.click(await screen.findByRole("button", { name: "Start the practice call" }));
describe("Rehearsal: the visual page", () => {
  it("opens with the ghost caller drawn large on a plate, a Practice stamp and one short line", async () => {
    page();
    await screen.findByRole("button", { name: "Start the practice call" });
    expect(document.querySelector("[data-hero='ghost']")).not.toBeNull();
    expect(document.querySelector(".stamp")?.textContent).toBe("Practice call. Not real.");
    expect(screen.getByText("Pick what you would do. Nothing is recorded or sent.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start the practice call" }).className).toContain("btn-plate");
  });
  it("keeps the longer explanation behind a disclosure", async () => {
    page();
    await screen.findByRole("button", { name: "Start the practice call" });
    const more = screen.getByText("What is this?").closest("details");
    expect(more?.textContent).toContain("A practice caller follows a known scam script");
  });
  it("shows the caller's line on a telegram strip and the choices as pictogram plates of equal look", async () => {
    page();
    await start();
    expect(screen.getByText("one hello").closest(".telegram")).not.toBeNull();
    const buttons = group().getAllByRole("button");
    expect(buttons).toHaveLength(3);
    const classes = new Set(buttons.map((b) => b.className));
    expect(classes.size).toBe(1);
    for (const button of buttons) expect(button.querySelector("svg[aria-hidden='true']")).not.toBeNull();
  });
  it("answers a calm choice with a safe plate and a risky one with an amber Think again plate", async () => {
    page();
    await start();
    fireEvent.click(group().getByRole("button", { name: "I will call back on the official number." }));
    expect(screen.getByTestId("rehearsal-feedback").getAttribute("data-tone")).toBe("safe");
    expect(screen.getByTestId("rehearsal-feedback").textContent).toContain("Good");
    fireEvent.click(group().getByRole("button", { name: "Fine, I will do it right now." }));
    expect(screen.getByTestId("rehearsal-feedback").getAttribute("data-tone")).toBe("amber");
    expect(screen.getByTestId("rehearsal-feedback").textContent).toContain("Think again");
  });
  it("ends on a toll ticket with one punched hole per safe choice", async () => {
    page();
    await start();
    fireEvent.click(group().getByRole("button", { name: "I will call back on the official number." }));
    fireEvent.click(group().getByRole("button", { name: "Fine, I will do it right now." }));
    fireEvent.click(group().getByRole("button", { name: "Hang up" }));
    const ticket = (await screen.findByText("Practice finished")).closest(".ticket");
    expect(ticket).not.toBeNull();
    expect(ticket?.querySelector("[data-holes]")?.getAttribute("data-holes")).toBe("2");
    expect(within(ticket as HTMLElement).getByText("Safe choices: 63 out of 100")).toBeTruthy();
  });
});
