import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { Stage } from "@keen/engine";
import { AppProviders } from "../../AppProviders.tsx";
import { createSettingsStore } from "../../settings/settings-store.ts";
import { INITIAL_STATION, type StationState } from "../core/station-step.ts";
import { INITIAL_STATE } from "../station-controller.ts";
import type { StationView } from "../runtime.ts";
import { StationScreen, type StationScreenProps } from "./StationScreen.tsx";
const memory = (): Storage => {
  const data = new Map<string, string>();
  return { get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null, key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => void data.delete(k), setItem: (k, v) => void data.set(k, v) };
};
const view = (over: Partial<StationState> = {}, extra: Partial<StationView> = {}): StationView => ({
  station: { ...INITIAL_STATION, ...over }, transcript: [], sessionOpen: true, announce: null, secretUnreadable: false, ...extra,
});
function show(props: Partial<StationScreenProps> = {}, calm = false) {
  const store = createSettingsStore(memory());
  store.update({ calm, lang: "en" });
  const all: StationScreenProps = {
    listening: { ...INITIAL_STATE, phase: "listening", localOnly: false },
    view: view(), hasSecret: false, onStart: vi.fn(), onStop: vi.fn(), onDismissHangup: vi.fn(), onCloseKeen: vi.fn(), ...props,
  };
  return render(<AppProviders store={store}><StationScreen {...all} /></AppProviders>);
}
const at = (n: Stage) => view({ displayedStage: n });
const frame = () => document.querySelector<HTMLElement>(".station-frame") as HTMLElement;
afterEach(cleanup);
describe("idle screen (S3)", () => {
  it("is the board with every lamp off and one huge Start listening plate with a pictogram", () => {
    show({ listening: { ...INITIAL_STATE, phase: "idle" } });
    const hero = screen.getByTestId("station-hero");
    expect(hero.querySelectorAll("[data-lamp='off']")).toHaveLength(5);
    expect(hero.querySelectorAll("[data-lamp='lit'], [data-lamp='ringing']")).toHaveLength(0);
    const start = screen.getByRole("button", { name: "Start listening" });
    expect(start.classList.contains("btn-plate")).toBe(true);
    expect(start.querySelector("svg")).not.toBeNull();
    expect(parseInt(start.style.minHeight, 10)).toBeGreaterThanOrEqual(80);
  });
});
describe("listening at stage 0 (S3)", () => {
  it("shows Keen is listening and exactly one slowly breathing lamp, no board", () => {
    show();
    expect(screen.getByText("Keen is listening to this call.")).toBeDefined();
    expect(document.querySelectorAll(".jack-ringing")).toHaveLength(1);
    expect(screen.queryByTestId("station-hero")).toBeNull();
  });
  it("breathes only at stage 0: from stage 1 nothing but the border moves", () => {
    show({ view: at(1) });
    expect(document.querySelectorAll(".jack-ringing")).toHaveLength(0);
  });
});
describe("meter lamps over pictograms (S3)", () => {
  it("lights the reached stages, marks the current one and prints number and label large", () => {
    show({ view: at(3) });
    const cells = screen.getAllByTestId("meter-stage");
    expect(cells).toHaveLength(5);
    expect(cells.map((c) => c.getAttribute("data-lit"))).toEqual(["true", "true", "true", "false", "false"]);
    expect(cells.filter((c) => c.getAttribute("data-current") === "true")).toHaveLength(1);
    expect(cells[2]?.getAttribute("data-current")).toBe("true");
    cells.forEach((c, i) => expect(c.querySelector(`[data-stage='${i + 1}']`)).not.toBeNull());
    const live = screen.getByTestId("meter-live");
    expect(live.textContent).toBe("Step 3 of 5: Told to keep it secret");
    expect(live.className).toContain("station-large");
  });
});
describe("rite card (S3)", () => {
  it("is a white plate with a speech-bubble cue and a 40 px line", () => {
    show({ view: at(2) });
    const card = screen.getByRole("region", { name: "You could say:" });
    expect(card.classList.contains("plate")).toBe(true);
    expect(within(card).getByTestId("rite-cue").textContent).toBe("You could say:");
    expect(within(card).getByTestId("rite-line").className).toContain("rite-line");
  });
});
describe("border colour follows the stage (S3)", () => {
  it.each([[1, "stage-1"], [2, "stage-2"], [3, "stage-3"], [4, "stage-4"]] as const)("stage %i uses its own colour", (n, token) => {
    show({ view: at(n) });
    expect(frame().getAttribute("style")).toContain(`var(--color-${token})`);
  });
  it("is black for the mourning border", () => {
    show({ view: view({ displayedStage: 3, keen: { fired: true, closed: true } }) });
    expect(frame().getAttribute("style")).toContain("var(--color-mourning)");
  });
});
describe("cut-in, family and degraded plates (S3)", () => {
  it("shows Keen spoke on the call with a speaker only once it did", () => {
    show({ view: view({ displayedStage: 3, cutIn: { status: "waiting", waitUntil: 5, line: null } }) });
    expect(screen.queryByText("Keen spoke on the call")).toBeNull();
    cleanup();
    show({ view: view({ displayedStage: 3, cutIn: { status: "spoken", waitUntil: null, line: "cutin.listening" } }) });
    const plate = screen.getByTestId("cutin-plate");
    expect(plate.textContent).toContain("Keen spoke on the call");
    expect(plate.querySelector("svg")).not.toBeNull();
  });
  it("never says Keen spoke for a line that was only shown as text, and shows the line instead", () => {
    show({ view: view({ displayedStage: 3, cutIn: { status: "text", waitUntil: null, line: "cutin.listening" } }) });
    const plate = screen.getByTestId("cutin-plate");
    expect(screen.queryByText("Keen spoke on the call")).toBeNull();
    expect(plate.textContent).toContain("Keen's line is shown on screen");
    expect(plate.textContent).toContain("This is Keen, the operator. I am listening to this call.");
  });
  it("still tells the family news that is true after a text-only cut-in", () => {
    show({ view: view({ displayedStage: 3, notified: true, cutIn: { status: "text", waitUntil: null, line: "cutin.listening" } }) });
    expect(screen.getByText("Your family has been alerted.")).not.toBeNull();
  });
  it("seats a cord and says the family has joined only when a guardian joined", () => {
    show({ view: view({ displayedStage: 3 }) });
    expect(screen.queryByTestId("family-joined")).toBeNull();
    cleanup();
    show({ view: view({ displayedStage: 3, joined: true }) });
    const joined = screen.getByTestId("family-joined");
    expect(joined.textContent).toContain("Your family has joined.");
    expect(joined.querySelector("[data-seated='true']")).not.toBeNull();
  });
  it("says the family was alerted only after a guardian was notified", () => {
    show({ view: view({ displayedStage: 3 }) });
    expect(screen.queryByText("Your family has been alerted.")).toBeNull();
  });
  it("draws the degraded badge as a plate with a pictogram", () => {
    show({ view: view({ degraded: true }) });
    const badge = screen.getByTestId("degraded-badge");
    expect(badge.classList.contains("plate")).toBe(true);
    expect(badge.querySelector("svg")).not.toBeNull();
  });
});
describe("from stage 4 (S3)", () => {
  it("keeps the meter, the rite card and one action, with no board or decoration", () => {
    show({ view: at(4) });
    expect(screen.queryByTestId("station-hero")).toBeNull();
    expect(screen.getByTestId("meter-live")).toBeDefined();
    expect(screen.getByRole("region", { name: "You could say:" })).toBeDefined();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});

describe("density at stage 3 and 4 (P6)", () => {
  const cutIn = { status: "shown", waitUntil: null, line: "cutin.alerted" } as const;
  const keepAwake = "Please keep the screen on while Keen listens.";
  const listeningNoWake = { ...INITIAL_STATE, phase: "listening", localOnly: false, wakeLock: "failed" } as const;
  it("puts the keep-the-screen-on note in one small line below Stop, not above it", () => {
    show({ view: at(3), listening: listeningNoWake });
    const note = screen.getByText(keepAwake);
    const stop = screen.getByRole("button", { name: "Stop listening" });
    expect(stop.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(note.className).toContain("fs-18");
    expect(note.closest(".plate")).not.toBeNull();
  });
  it("from stage 4 drops the 'Keen spoke' history plate but keeps the true family news", () => {
    show({ view: view({ displayedStage: 4, notified: true, cutIn: { ...cutIn, line: "cutin.alerted" } }) });
    expect(screen.queryByTestId("cutin-plate")).toBeNull();
    expect(screen.getByText("Your family has been alerted.")).toBeDefined();
    expect(screen.queryByRole("link", { name: "Change settings" })).toBeNull();
  });
  it("shows the 'Keen spoke' plate at stage 3", () => {
    show({ view: view({ displayedStage: 3, notified: true, cutIn }) });
    expect(screen.getByTestId("cutin-plate")).toBeDefined();
  });
});
