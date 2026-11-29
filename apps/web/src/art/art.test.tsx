// F2: every piece of the art kit renders, is hidden from assistive technology unless it is given a title,
// and carries its state in a data attribute that the CSS and the tests can read.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Stage } from "@keen/engine";
import {
  BankCard, Board, Cord, Family, Gear, GhostCaller, Globe, JackLamp, KeenMark, KeenWordmark, Language, Law, Microphone,
  NoRecording, PhoneHandset, Plate, RedactionBar, Speaker, StagePictogram, Stamp, TelegramForm, Telegram, Ticket, TollTicket, lampsForStage,
} from "./index.ts";
afterEach(cleanup);
const svgOf = (container: HTMLElement): SVGSVGElement => {
  const svg = container.querySelector("svg");
  if (svg === null) throw new Error("no svg rendered");
  return svg;
};
const PICTOS = { Microphone, RedactionBar, Family, NoRecording, Law, PhoneHandset, Globe, BankCard, Telegram, Ticket, GhostCaller, Gear, Speaker, Language };
const STAGES: readonly Stage[] = [0, 1, 2, 3, 4, 5];
describe("decorative by default, labelled on request", () => {
  it.each([
    ["KeenMark", <KeenMark key="a" />], ["JackLamp", <JackLamp key="b" />], ["Cord", <Cord key="c" />],
    ["StagePictogram", <StagePictogram key="d" stage={2} />], ["Board", <Board key="e" />],
  ])("%s is aria-hidden without a title", (_name, element) => {
    const { container } = render(element);
    expect(svgOf(container).getAttribute("aria-hidden")).toBe("true");
    expect(svgOf(container).getAttribute("role")).toBeNull();
  });
  it.each(Object.entries(PICTOS))("picto %s renders and is aria-hidden without a title", (_name, Picto) => {
    const { container } = render(<Picto />);
    expect(svgOf(container).getAttribute("aria-hidden")).toBe("true");
  });
  it("a title turns the drawing into a labelled image", () => {
    render(<JackLamp state="lit" title="Stage 2 reached" />);
    expect(screen.getByRole("img", { name: "Stage 2 reached" })).toBeTruthy();
  });
  it("uses the colours of the theme, never a literal", () => {
    const { container } = render(<Board lamps={lampsForStage(3, true)} cords={[3]} />);
    expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(/);
  });
});
describe("StagePictogram", () => {
  it.each(STAGES)("draws a badge with a glyph for stage %i", (stage) => {
    const { container } = render(<StagePictogram stage={stage} />);
    expect(svgOf(container).getAttribute("data-stage")).toBe(String(stage));
    expect(container.querySelectorAll("circle, path, rect").length).toBeGreaterThan(3);
  });
  it("gives every stage a different drawing", () => {
    const drawings = new Set(STAGES.map((stage) => { const { container, unmount } = render(<StagePictogram stage={stage} />); const html = container.innerHTML; unmount(); return html; }));
    expect(drawings.size).toBe(6);
  });
});
describe("JackLamp", () => {
  it.each(["off", "lit", "ringing"] as const)("sets data-state=%s", (state) => {
    const { container } = render(<JackLamp state={state} />);
    expect(svgOf(container).getAttribute("data-state")).toBe(state);
    expect(svgOf(container).classList.contains("jack-ringing")).toBe(state === "ringing");
  });
  it("an unlit lamp has a dashed ink rim and a lit one has a highlight", () => {
    const off = render(<JackLamp state="off" />).container;
    expect(off.querySelector("[stroke-dasharray]")).not.toBeNull();
    cleanup();
    const lit = render(<JackLamp state="lit" />).container;
    expect(lit.querySelector("[stroke-dasharray]")).toBeNull();
  });
});
describe("Cord", () => {
  it.each([true, false])("sets data-seated=%s and draws the plug that the CSS moves", (seated) => {
    const { container } = render(<Cord seated={seated} />);
    expect(svgOf(container).getAttribute("data-seated")).toBe(String(seated));
    expect(container.querySelector(".cord-plug")).not.toBeNull();
  });
});
describe("Board", () => {
  it("lampsForStage lights lamps 1 to the stage and rings only the current one", () => {
    expect(lampsForStage(0)).toEqual(["off", "off", "off", "off", "off"]);
    expect(lampsForStage(3)).toEqual(["lit", "lit", "lit", "off", "off"]);
    expect(lampsForStage(3, true)).toEqual(["lit", "lit", "ringing", "off", "off"]);
  });
  it("draws five lamps and a cord only where it is plugged in", () => {
    const { container } = render(<Board lamps={lampsForStage(2)} cords={[2, 4]} />);
    expect(container.querySelectorAll("[data-lamp]")).toHaveLength(5);
    expect([...container.querySelectorAll("[data-jack]")].map((j) => j.getAttribute("data-corded"))).toEqual(["false", "true", "false", "true", "false"]);
    expect([...container.querySelectorAll("[data-lamp]")].map((l) => l.getAttribute("data-lamp"))).toEqual(["lit", "lit", "off", "off", "off"]);
  });
});
describe("Plate, TollTicket, TelegramForm, Stamp, KeenWordmark", () => {
  it("Plate renders its children on top of four rivets, with a chip when asked", () => {
    const { container } = render(<Plate tone="danger" chipped><p>Hello</p></Plate>);
    expect(screen.getByText("Hello")).toBeTruthy();
    expect(container.querySelectorAll(".rivet")).toHaveLength(4);
    expect(container.querySelector("svg")).not.toBeNull();
    expect(container.firstElementChild?.className).toContain("plate-danger");
  });
  it("TollTicket prints the serial and punches the requested holes, never more than five", () => {
    const { container } = render(<TollTicket tone="amber" serial="No. 0042" holes={9}>Body</TollTicket>);
    expect(screen.getByText("No. 0042")).toBeTruthy();
    expect(container.querySelector("[data-holes]")?.getAttribute("data-holes")).toBe("5");
    expect((container.firstElementChild as HTMLElement).style.getPropertyValue("--ticket-tone")).toBe("var(--color-amber)");
  });
  it("TelegramForm shows the header word that the caller passes", () => {
    render(<TelegramForm header="TAAR"><p>Station nickname</p></TelegramForm>);
    expect(screen.getByText("TAAR")).toBeTruthy();
    expect(screen.getByText("Station nickname")).toBeTruthy();
  });
  it("Stamp shows the words that the caller passes", () => {
    render(<Stamp text="Buried" />);
    expect(screen.getByText("Buried").className).toContain("stamp");
  });
  it("KeenWordmark is IM Fell at 28 px or more", () => {
    render(<KeenWordmark size={12} />);
    const mark = screen.getByText("Keen");
    expect(mark.className).toContain("font-wordmark");
    expect(parseInt(mark.style.fontSize, 10)).toBeGreaterThanOrEqual(28);
  });
  it("Language is two paths-only speech bubbles (no font glyphs that blur at 24 px)", () => {
    const { container } = render(<Language size={24} />);
    const svg = svgOf(container);
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.querySelector("text")).toBeNull();
    expect(svg.querySelectorAll("path").length).toBe(4);
  });
});
