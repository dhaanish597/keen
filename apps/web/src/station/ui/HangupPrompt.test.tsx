import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AppProviders } from "../../AppProviders.tsx";
import { createSettingsStore } from "../../settings/settings-store.ts";
import { HangupPrompt } from "./HangupPrompt.tsx";
const memory = (): Storage => {
  const data = new Map<string, string>();
  return { get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null, key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => void data.delete(k), setItem: (k, v) => void data.set(k, v) };
};
const ui = (onDismiss: () => void) => <AppProviders store={createSettingsStore(memory())}><HangupPrompt onDismiss={onDismiss} /></AppProviders>;
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const action = () => screen.getByRole("button", { name: /Hold: I hung up/ });
beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });
describe("HangupPrompt (R9)", () => {
  it("is an alertdialog with the title and body, and focus on its one action", () => {
    render(ui(() => undefined));
    const dialog = screen.getByRole("alertdialog", { name: "Please hang up now." });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByText("Your family asked.")).toBeDefined();
    expect(document.activeElement).toBe(action());
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
  it("closes only after a 2 s hold, never by itself, Escape or a tap", () => {
    const onDismiss = vi.fn();
    render(ui(onDismiss));
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    fireEvent.click(action());
    advance(60_000);
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.pointerDown(action(), { pointerType: "touch" });
    advance(1_900);
    fireEvent.pointerUp(action());
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.pointerDown(action(), { pointerType: "touch" });
    advance(2_100);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
  it("does not call, mute or end anything: it has no other action", () => {
    render(ui(() => undefined));
    expect(screen.queryByRole("link")).toBeNull();
  });
});
