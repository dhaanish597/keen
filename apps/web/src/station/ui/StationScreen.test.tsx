import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { Stage } from "@keen/engine";
import { Announcer } from "../../a11y/Announcer.tsx";
import { AppProviders } from "../../AppProviders.tsx";
import { createSettingsStore } from "../../settings/settings-store.ts";
import { INITIAL_STATION, type StationState } from "../core/station-step.ts";
import { INITIAL_STATE, type StationViewState } from "../station-controller.ts";
import type { StationView } from "../runtime.ts";
import { StationScreen, type StationScreenProps } from "./StationScreen.tsx";
const memory = (): Storage => {
  const data = new Map<string, string>();
  return { get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null, key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => void data.delete(k), setItem: (k, v) => void data.set(k, v) };
};
const view = (over: Partial<StationState> = {}, extra: Partial<StationView> = {}): StationView => ({
  station: { ...INITIAL_STATION, ...over }, transcript: [], sessionOpen: true, announce: null, secretUnreadable: false, ...extra,
});
function show(props: Partial<StationScreenProps> = {}, settings: { calm?: boolean; lang?: "en" | "hi" } = {}) {
  const store = createSettingsStore(memory());
  store.update({ calm: settings.calm ?? false, lang: settings.lang ?? "en" });
  const all: StationScreenProps = {
    listening: { ...INITIAL_STATE, phase: "listening", localOnly: false } satisfies StationViewState,
    view: view(), hasSecret: false, onStart: vi.fn(), onStop: vi.fn(), onDismissHangup: vi.fn(), onCloseKeen: vi.fn(), ...props,
  };
  const ui = (p: StationScreenProps) => <AppProviders store={store}><Announcer /><StationScreen {...p} /></AppProviders>;
  const result = render(ui(all));
  return { ...result, props: all, update: (next: Partial<StationScreenProps>) => result.rerender(ui({ ...all, ...next })) };
}
const announcer = () => document.querySelector("[data-announcer]") as HTMLElement;
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const stage = (n: Stage) => view({ displayedStage: n });
describe("replay link", () => {
  it("offers a small link to /replay while the station is idle, and not during a call", () => {
    show({ listening: { ...INITIAL_STATE, phase: "idle" } });
    const link = screen.getByRole("link", { name: "See a replay" });
    expect(link.getAttribute("href")).toBe("/replay");
    cleanup();
    show();
    expect(screen.queryByRole("link", { name: "See a replay" })).toBeNull();
  });
  it("is not shown on the replay page's own station (it has its own controls)", () => {
    show({ listening: { ...INITIAL_STATE, phase: "idle" }, controls: <p>controls</p> });
    expect(screen.queryByRole("link", { name: "See a replay" })).toBeNull();
  });
});
describe("meter (R7.1)", () => {
  it.each([[0, "Nothing worrying heard yet"], [1, "Claiming to be an official"], [2, "Making accusations"], [3, "Told to keep it secret"], [4, "Pushed to act fast"], [5, "Asking for money or codes"]] as const)(
    "stage %i shows only the plain label %s",
    (n, label) => {
      show({ view: stage(n) });
      expect(screen.getAllByText(new RegExp(label)).length).toBeGreaterThan(0);
      expect(document.body.textContent).not.toMatch(/Wail|Possession|banshee|keening/i);
    },
  );
  it("shows the summary as plain text; the one Announcer says each change once (R6.1, R6.2)", () => {
    const { update } = show({ view: stage(1) });
    expect(screen.getByTestId("meter-live").textContent).toContain("Step 1 of 5");
    expect(screen.getByTestId("meter-live").getAttribute("aria-live")).toBeNull();
    expect(announcer().textContent).toBe("");
    update({ view: stage(2) });
    expect(screen.getByTestId("meter-live").textContent).toContain("Step 2 of 5");
    expect(announcer().textContent).toBe("Step 2 of 5: Making accusations");
    update({ view: stage(2) });
    expect(announcer().textContent).toBe("Step 2 of 5: Making accusations");
    act(() => { vi.advanceTimersByTime(1_001); });
    expect(announcer().textContent).toBe("");
    expect(document.querySelectorAll('[aria-live], [role="status"], [role="log"]')).toHaveLength(1);
  });
  it("says the family line the runtime raised once, with the same text as the screen", () => {
    const { update } = show({ view: stage(3) });
    update({ view: view({ displayedStage: 3, notified: true, cutIn: { status: "shown", waitUntil: null, line: "cutin.alerted" } }, { announce: "station.family.alerted" }) });
    expect(announcer().textContent).toBe("Your family has been alerted.");
    expect(within(screen.getByTestId("family-note")).getByText("Your family has been alerted.")).toBeDefined();
  });
  it("says a note once when it appears, and the note itself is plain text", () => {
    const { update, props } = show({ view: stage(0) });
    update({ listening: { ...props.listening, micDenied: true } });
    expect(announcer().textContent).toBe("The microphone is not allowed. Open this site's settings in the browser, allow the microphone, then press Start listening.");
    expect(screen.getByText(announcer().textContent as string, { selector: "p" }).getAttribute("role")).toBeNull();
  });
  it("does not speak the stage through the polite region when the keen card opens (R6.4)", () => {
    const { update } = show({ view: stage(4) });
    update({ view: view({ displayedStage: 5, keen: { fired: true, closed: false } }) });
    expect(screen.getByRole("alertdialog")).toBeDefined();
    expect(announcer().textContent).toBe("");
    update({ view: view({ displayedStage: 5, keen: { fired: true, closed: true } }) });
    expect(announcer().textContent).toBe("");
  });
  it("draws five lamps and lights as many as the stage, without colour alone", () => {
    show({ view: stage(3) });
    const lamps = screen.getAllByTestId("lamp");
    expect(lamps).toHaveLength(5);
    expect(lamps.filter((l) => l.getAttribute("data-lit") === "true")).toHaveLength(3);
  });
});
describe("rite card (R7.3)", () => {
  it.each([[1, "I will call back on the official number."], [2, "I will check this with my family first."], [3, "I don't keep secrets from my family."], [4, "I will not decide anything on this call."]] as const)(
    "stage %i shows its rite line", (n, line) => {
      show({ view: stage(n) });
      expect(screen.getByText(line)).toBeDefined();
    });
  it("shows none at stage 0", () => {
    show({ view: stage(0) });
    expect(screen.queryByText(/call back on the official/)).toBeNull();
  });
});
describe("degraded badge (R6.1)", () => {
  it("shows while listening with no session, or after a lexicon-only answer, and clears", () => {
    const { unmount } = show({ view: view({}, { sessionOpen: false }) });
    expect(screen.getByText(/checking on this device only/)).toBeDefined();
    unmount();
    const second = show({ view: view({ degraded: true }) });
    expect(screen.getByText(/checking on this device only/)).toBeDefined();
    second.unmount();
    show({ view: view({ degraded: false }) });
    expect(screen.queryByText(/checking on this device only/)).toBeNull();
  });
  it("is not shown before listening starts", () => {
    show({ listening: { ...INITIAL_STATE, phase: "idle" }, view: view({}, { sessionOpen: false }) });
    expect(screen.queryByText(/checking on this device only/)).toBeNull();
  });
});
describe("help footer and controls (R10.3)", () => {
  it("has the 1930 link on idle and listening screens", () => {
    const screens: Partial<StationScreenProps>[] = [
      { listening: { ...INITIAL_STATE, phase: "idle" } },
      { view: stage(2) },
      { view: stage(4) },
    ];
    for (const props of screens) {
      const shown = show(props);
      expect(screen.getAllByRole("link", { name: /1930/ })[0]?.getAttribute("href")).toBe("tel:1930");
      shown.unmount();
    }
  });
  it("offers Start when idle and Stop when listening", () => {
    const idle = show({ listening: { ...INITIAL_STATE, phase: "idle" } });
    fireEvent.click(screen.getByRole("button", { name: "Start listening" }));
    expect(idle.props.onStart).toHaveBeenCalled();
    idle.unmount();
    const live = show();
    fireEvent.click(screen.getByRole("button", { name: "Stop listening" }));
    expect(live.props.onStop).toHaveBeenCalled();
  });
  it("explains a denied microphone, a missing recogniser and the Tamil note", () => {
    show({ listening: { ...INITIAL_STATE, phase: "idle", micDenied: true } });
    expect(screen.getByText(/microphone is not allowed/)).toBeDefined();
    cleanup();
    show({ listening: { ...INITIAL_STATE, phase: "idle", speechSupported: false } });
    expect(screen.getByText(/cannot listen/)).toBeDefined();
    cleanup();
    show({ listening: { ...INITIAL_STATE, phase: "listening", speechNoteKey: "station.speech.ta_pending" } });
    expect(screen.getByText(/Tamil listening is not checked/)).toBeDefined();
    cleanup();
    show({ listening: { ...INITIAL_STATE, phase: "listening", offlineSpeech: true } });
    expect(screen.getByText(/cannot hear right now/)).toBeDefined();
  });
});
describe("cut-in and family text (R8)", () => {
  it("shows the cut-in line as text, and the family lines only once they are true", () => {
    show({ view: view({ displayedStage: 3, cutIn: { status: "spoken", waitUntil: null, line: "cutin.listening" } }) });
    expect(screen.getByText(/I am listening to this call/)).toBeDefined();
    expect(screen.queryByText("Your family has been alerted.")).toBeNull();
    cleanup();
    show({ view: view({ displayedStage: 3, cutIn: { status: "shown", waitUntil: null, line: "cutin.listening" }, notified: true }) });
    expect(within(screen.getByTestId("family-note")).getByText("Your family has been alerted.")).toBeDefined();
  });
  it("shows what was heard, redacted, under the meter", () => {
    show({ view: view({ displayedStage: 2 }, { transcript: ["hello caller"] }) });
    expect(screen.getByText("hello caller")).toBeDefined();
  });
});
describe("hang-up prompt and the keen card (R9, the-keen R2.5, R3.5)", () => {
  it("shows one hang-up prompt however many requests came, over the meter", () => {
    show({ view: view({ displayedStage: 3, hangupPrompt: true }) });
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    expect(screen.getByRole("alertdialog", { name: "Please hang up now." })).toBeDefined();
    expect(screen.getByText(/Told to keep it secret/)).toBeDefined();
  });
  it("shows only the keen card and the help footer while the card is open", () => {
    show({ view: view({ displayedStage: 5, keen: { fired: true, closed: false } }, { transcript: ["hello caller"] }) });
    expect(screen.getByRole("alertdialog", { name: "This sounds like a scam." })).toBeDefined();
    expect(screen.queryByText("hello caller")).toBeNull();
    expect(screen.queryByRole("button", { name: "Stop listening" })).toBeNull();
    expect(screen.queryByTestId("meter-live")).toBeNull();
    expect(screen.getByRole("link", { name: /1930/ }).getAttribute("href")).toBe("tel:1930");
  });
  it("uses the secret-word rite only when the family set one", () => {
    const open = view({ displayedStage: 5, keen: { fired: true, closed: false } });
    show({ view: open, hasSecret: true });
    expect(screen.getByText("Ask the caller for our family's secret word.")).toBeDefined();
  });
  it("swaps the card headline when Hang up now arrives, with no second dialog", () => {
    show({ view: view({ displayedStage: 5, keenHangup: true, keen: { fired: true, closed: false } }) });
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    expect(screen.getByRole("alertdialog", { name: "Please hang up now." })).toBeDefined();
  });
  it("keeps the stage-5 plain label after the card is closed", () => {
    show({ view: view({ displayedStage: 5, keen: { fired: true, closed: true } }) });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByTestId("meter-live").textContent).toContain("Asking for money or codes");
  });
});
describe("escalation layout (R7.4, R7.5, R7.6)", () => {
  const frame = () => document.querySelector<HTMLElement>(".station-frame") as HTMLElement;
  it.each([[0, "0px"], [1, "2px"], [2, "4px"], [3, "6px"], [4, "8px"]] as const)("stage %i has a %s border", (n, width) => {
    show({ view: stage(n) });
    expect(frame().style.borderWidth).toBe(width);
  });
  it("keeps the 16 px mourning border after the keen card is closed", () => {
    show({ view: view({ displayedStage: 3, keen: { fired: true, closed: true } }) });
    expect(frame().style.borderWidth).toBe("16px");
  });
  it("at stage 4 hides the transcript, the settings entry and the wordmark, and adds 10% to the text", () => {
    show({ view: view({ displayedStage: 4 }, { transcript: ["hello caller"] }) });
    expect(screen.queryByText("hello caller")).toBeNull();
    expect(screen.queryByRole("link", { name: "Change settings" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("sr-only");
    expect(frame().style.getPropertyValue("--station-scale")).toBe("1.1");
    expect(screen.getByRole("link", { name: /1930/ })).toBeDefined();
  });
  it("shows the transcript and the settings entry below stage 4, at normal size", () => {
    show({ view: view({ displayedStage: 3 }, { transcript: ["hello caller"] }) });
    expect(screen.getByText("hello caller")).toBeDefined();
    expect(screen.getByRole("link", { name: "Change settings" }).getAttribute("href")).toBe("/settings");
    expect(frame().style.getPropertyValue("--station-scale")).toBe("1");
  });
  it("animates only the border, and nothing in calm mode or under reduced motion", () => {
    show({ view: stage(2) });
    expect(frame().getAttribute("data-motion")).toBe("border");
    expect(document.querySelectorAll("[class*=animate-], [data-animated]")).toHaveLength(0);
    cleanup();
    show({ view: stage(2) }, { calm: true });
    expect(frame().getAttribute("data-motion")).toBe("none");
    cleanup();
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduced-motion"), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
    show({ view: stage(2) });
    expect(frame().getAttribute("data-motion")).toBe("none");
    vi.unstubAllGlobals();
  });
});

describe("listening stopped while a card is open (bugfix-keen-card-self-close)", () => {
  const stopped = { ...INITIAL_STATE, phase: "idle", stoppedOpen: true, micDenied: true } satisfies StationViewState;
  it("keeps the keen card, says that listening stopped, and the Announcer says it once", () => {
    const { update } = show({ view: view({ keen: { fired: true, closed: false } }) });
    update({ listening: stopped });
    expect(screen.getByRole("alertdialog")).toBeDefined();
    expect(screen.getByTestId("keen-stopped-note")).toBeDefined();
    act(() => { vi.advanceTimersByTime(10); });
    expect(announcer().textContent).toContain("Listening has stopped.");
  });
  it("keeps the hang-up prompt and shows the note on the screen behind it", () => {
    show({ listening: stopped, view: view({ hangupPrompt: true }) });
    expect(screen.getByRole("alertdialog", { name: "Please hang up now." })).toBeDefined();
    expect(screen.getByText("Listening has stopped. This stays here until you close it.")).toBeDefined();
  });
});
describe("secret word could not be loaded (bugfix-secret-word-mask, Expected 5)", () => {
  const message = "The secret word could not be loaded. Nothing is sent from this device until it is. Keen keeps listening here.";
  it("says so calmly, in text and through the announcer, and says nothing otherwise", () => {
    const { update } = show();
    update({ view: view({}, { secretUnreadable: true }) });
    expect(screen.getAllByText(message).some((node) => node.tagName === "P" && !node.closest("[data-announcer]"))).toBe(true);
    act(() => { vi.advanceTimersByTime(10); });
    expect(announcer().textContent).toContain(message);
    cleanup();
    show();
    expect(screen.queryAllByText(message)).toEqual([]);
  });
});

