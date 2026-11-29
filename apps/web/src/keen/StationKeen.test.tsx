import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AppProviders } from "../AppProviders.tsx";
import { createSettingsStore } from "../settings/settings-store.ts";
import { StationKeen, type StationKeenProps } from "./StationKeen.tsx";
const memory = (): Storage => {
  const data = new Map<string, string>();
  return { get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null, key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => void data.delete(k), setItem: (k, v) => void data.set(k, v) };
};
function show(props: Partial<StationKeenProps> = {}, calm = false) {
  const store = createSettingsStore(memory());
  store.update({ calm });
  const all: StationKeenProps = { hasSecret: false, hangupRequested: false, onClose: vi.fn(), ...props };
  return { ...render(<AppProviders store={store}><StationKeen {...all} /></AppProviders>), onClose: all.onClose };
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });
describe("StationKeen (the-keen R2)", () => {
  it("shows the headline, the callback rite and the ward when there is no secret word", () => {
    show();
    expect(screen.getByRole("alertdialog", { name: "This sounds like a scam." })).toBeDefined();
    expect(screen.getByText("Hang up and call your family on their usual number.")).toBeDefined();
    expect(screen.getByText("Real officials will let you call back tomorrow.")).toBeDefined();
  });
  it("shows the secret-word rite when the family set one, and never the word", () => {
    show({ hasSecret: true });
    expect(screen.getByText("Ask the caller for our family's secret word.")).toBeDefined();
  });
  it("swaps the headline for the hang-up title instead of opening a second dialog", () => {
    show({ hangupRequested: true });
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    expect(screen.getByRole("alertdialog", { name: "Please hang up now." })).toBeDefined();
  });
  it("says once, in one short line, that listening stopped, and shows nothing when it did not", () => {
    show({ stopped: true });
    expect(screen.getByTestId("keen-stopped-note").textContent).toBe("Listening has stopped. This stays here until you close it.");
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    cleanup();
    show();
    expect(screen.queryByTestId("keen-stopped-note")).toBeNull();
  });
  it("keeps the help footer inside the card, with one hold action", () => {
    show();
    expect(screen.getByRole("link", { name: /1930/ }).getAttribute("href")).toBe("tel:1930");
    expect(screen.getByRole("button", { name: /Hold: I hung up/ })).toBeDefined();
  });
  it("closes only after a 2 s hold, and looks the same in calm and night modes", () => {
    const night = show();
    const nightHtml = document.querySelector("[role=alertdialog]")?.className;
    night.unmount();
    const calm = show({}, true);
    expect(document.querySelector("[role=alertdialog]")?.className).toBe(nightHtml);
    const button = screen.getByRole("button", { name: /Hold: I hung up/ });
    fireEvent.pointerDown(button, { pointerType: "touch" });
    act(() => void vi.advanceTimersByTime(1_900));
    fireEvent.pointerUp(button);
    expect(calm.onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(button, { pointerType: "touch" });
    act(() => void vi.advanceTimersByTime(2_100));
    expect(calm.onClose).toHaveBeenCalledTimes(1);
  });
});
describe("StationKeen, enamel (S4)", () => {
  it("shows a small speaker plate only while Keen is speaking", () => {
    show();
    expect(screen.queryByTestId("keen-speaking")).toBeNull();
    cleanup();
    show({ voicePlaying: true });
    const plate = screen.getByTestId("keen-speaking");
    expect(plate.textContent).toBe("Keen is speaking");
    expect(plate.querySelector("svg")).not.toBeNull();
    expect(plate.classList.contains("plate")).toBe(true);
  });
});
