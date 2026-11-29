// calm-accessibility 2.3 · R6.1 R6.2: one polite region, empty at first, cleared after 1 s.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../AppProviders.tsx";
import { createSettingsStore } from "../settings/settings-store.ts";
import type { AnnounceState } from "./announce.ts";
import { Announcer, useAnnounceMessages, useAnnounceState, type Message } from "./Announcer.tsx";
const base: AnnounceState = { stage: 0, cutIn: "", familyAlerted: false, familyJoined: 0, degraded: false, connection: "online", progress: null, result: null };
function Screen(props: Readonly<{ state: AnnounceState }>) {
  useAnnounceState(props.state);
  return <p>screen</p>;
}
const ui = (state: AnnounceState) => (
  <AppProviders store={createSettingsStore(window.localStorage)}><Announcer /><Screen state={state} /></AppProviders>
);
beforeEach(() => { vi.useFakeTimers(); window.localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const region = () => document.querySelector("[data-announcer]") as HTMLElement;
describe("Announcer", () => {
  it("is one polite status region, mounted at load and empty", () => {
    render(ui(base));
    expect(document.querySelectorAll("[data-announcer]")).toHaveLength(1);
    expect(region().getAttribute("role")).toBe("status");
    expect(region().getAttribute("aria-live")).toBe("polite");
    expect(region().textContent).toBe("");
  });
  it("announces a change once, in the chosen language's key text, then clears after 1 s so the same text can come again", () => {
    const view = render(ui(base));
    view.rerender(ui({ ...base, stage: 3 }));
    expect(region().textContent).toBe("Told to keep it secret");
    act(() => { vi.advanceTimersByTime(999); });
    expect(region().textContent).not.toBe("");
    act(() => { vi.advanceTimersByTime(2); });
    expect(region().textContent).toBe("");
    view.rerender(ui({ ...base, stage: 3 }));
    expect(region().textContent).toBe("");
    view.rerender(ui({ ...base, stage: 4 }));
    expect(region().textContent).not.toBe("");
  });
  it("says nothing on a re-render with the same state", () => {
    const view = render(ui({ ...base, stage: 2 }));
    view.rerender(ui({ ...base, stage: 2 }));
    expect(region().textContent).toBe("");
  });
  it("puts two changes of one update into one write", () => {
    const view = render(ui(base));
    view.rerender(ui({ ...base, stage: 3, familyAlerted: true }));
    expect(region().textContent).toBe("Told to keep it secret Your family has been alerted.");
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });
});

function Messages(props: Readonly<{ messages: readonly (Message | null)[] }>) {
  useAnnounceMessages(props.messages);
  return <p>screen</p>;
}
const withMessages = (messages: readonly (Message | null)[]) => (
  <AppProviders store={createSettingsStore(window.localStorage)}><Announcer /><Messages messages={messages} /></AppProviders>
);
const stageMessage = (n: number, quiet = false): Message => ({
  id: `stage:${n}`, quiet, say: (t) => t("station.meter.summary", { n, label: t(`stage.${n}.plain`) }),
});
describe("useAnnounceMessages (one call per screen)", () => {
  it("says nothing on the first render, then each changed slot once, with the text the screen builds", () => {
    const view = render(withMessages([stageMessage(1), null]));
    expect(region().textContent).toBe("");
    view.rerender(withMessages([stageMessage(2), null]));
    expect(region().textContent).toBe("Step 2 of 5: Making accusations");
    act(() => { vi.advanceTimersByTime(1_001); });
    view.rerender(withMessages([stageMessage(2), null]));
    expect(region().textContent).toBe("");
  });
  it("puts changes in several slots into one write, in slot order, and announces a slot again after it was empty", () => {
    const view = render(withMessages([stageMessage(1), null]));
    const alerted: Message = { id: "alerted", say: (t) => t("station.family.alerted") };
    view.rerender(withMessages([stageMessage(2), alerted]));
    expect(region().textContent).toBe("Step 2 of 5: Making accusations Your family has been alerted.");
    act(() => { vi.advanceTimersByTime(1_001); });
    view.rerender(withMessages([stageMessage(2), null]));
    expect(region().textContent).toBe("");
    view.rerender(withMessages([stageMessage(2), alerted]));
    expect(region().textContent).toBe("Your family has been alerted.");
  });
  it("keeps a quiet slot silent and does not say it later", () => {
    const view = render(withMessages([stageMessage(4)]));
    view.rerender(withMessages([stageMessage(5, true)]));
    expect(region().textContent).toBe("");
    view.rerender(withMessages([stageMessage(5)]));
    expect(region().textContent).toBe("");
  });
  it("never adds a second live region", () => {
    render(withMessages([stageMessage(1)]));
    expect(document.querySelectorAll('[aria-live], [role="status"]')).toHaveLength(1);
  });
});
describe("Announcer state does not leak between tests (L5)", () => {
  it("a screen that pushes with no Announcer mounted leaves a stale message behind", () => {
    const view = render(<AppProviders store={createSettingsStore(window.localStorage)}><Messages messages={[stageMessage(1)]} /></AppProviders>);
    view.rerender(<AppProviders store={createSettingsStore(window.localStorage)}><Messages messages={[stageMessage(2)]} /></AppProviders>);
    expect(document.querySelector("[data-announcer]")).toBeNull();
  });
  it("the next Announcer to mount starts empty, even though the previous test pushed and never unmounted one", () => {
    render(withMessages([stageMessage(1)]));
    expect(region().textContent).toBe("");
  });
  it("mounting an Announcer drops a pending clear timer from before, so it cannot blank a later message", () => {
    const view = render(withMessages([stageMessage(1)]));
    view.rerender(withMessages([stageMessage(2)]));
    expect(region().textContent).not.toBe("");
    cleanup();
    const again = render(withMessages([stageMessage(1)]));
    again.rerender(withMessages([stageMessage(3)]));
    act(() => { vi.advanceTimersByTime(999); });
    expect(region().textContent).toBe("Step 3 of 5: Told to keep it secret");
  });
});
