import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioHub, AudioHubStore } from "../audio/context.ts";
import { keenSpec } from "../audio/sounds.ts";
import { I18nProvider } from "../i18n/I18nProvider.tsx";
import { HOLD_MS } from "../keen/hold.ts";
import { SeanceKeen, type SeanceKeenProps } from "./SeanceKeen.tsx";
import { useSeanceKeen } from "./useSeanceKeen.ts";
const SID = "abcdefghijklmnop";
beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });
const base: SeanceKeenProps = {
  nickname: "Amma", hangupStatus: "idle", availability: "ready", soundLocked: false, onHangup: () => undefined, onClose: () => undefined,
};
const show = (over: Partial<SeanceKeenProps> = {}) =>
  render(<I18nProvider lang="en" showPending><SeanceKeen {...base} {...over} /></I18nProvider>);
describe("SeanceKeen card (the-keen R7.1 to R7.5)", () => {
  it("shows the nickname in the headline, the plain stage label and the folklore label, with Hang up now as the one action", () => {
    show();
    expect(screen.getByRole("alertdialog")).toBeDefined();
    expect(screen.getByRole("heading", { name: "Amma's call sounds like a scam." })).toBeDefined();
    expect(screen.getByText("Asking for money or codes")).toBeDefined();
    expect(screen.getByText("The keen")).toBeDefined();
    expect(screen.getByRole("button", { name: "Hang up now" })).toBeDefined();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Hang up now" }));
  });
  it("Hang up now calls the host's gate, and the card shows sent, then seen, then unconfirmed from the gate's status", () => {
    const onHangup = vi.fn();
    const { rerender } = show({ onHangup });
    fireEvent.click(screen.getByRole("button", { name: "Hang up now" }));
    expect(onHangup).toHaveBeenCalledTimes(1);
    const again = (status: SeanceKeenProps["hangupStatus"]) => rerender(
      <I18nProvider lang="en" showPending><SeanceKeen {...base} onHangup={onHangup} hangupStatus={status} availability="wait" /></I18nProvider>,
    );
    again("sent");
    expect(screen.getByText("Sent. Keen is asking Amma to hang up.")).toBeDefined();
    again("seen");
    expect(screen.getByText("Keen showed Amma your message.")).toBeDefined();
    again("unconfirmed");
    expect(screen.getByText(/has not heard back from the station yet/)).toBeDefined();
  });
  it("offline: the action is disabled and says nothing was sent", () => {
    show({ availability: "offline" });
    expect(screen.getByRole("button", { name: "Hang up now" }).getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("Not connected right now, so this cannot be sent.")).toBeDefined();
  });
  it("in the cooldown without a status it asks to wait", () => {
    show({ availability: "wait" });
    expect(screen.getByText("Please wait a few seconds before sending this again.")).toBeDefined();
  });
  it("says what Keen can and cannot do, and never that the user hung up", () => {
    show();
    expect(screen.getByText("Keen can ask Amma to hang up. It cannot end the call.")).toBeDefined();
    expect(document.body.textContent).not.toMatch(/hung up/i);
  });
  it("closing needs the 2 s hold on its own area, and a tap does not close", () => {
    const onClose = vi.fn();
    show({ onClose });
    const hold = screen.getByRole("button", { name: "Hold to close if this is a false alarm" });
    fireEvent.click(hold);
    fireEvent.pointerDown(hold, { pointerType: "touch" });
    act(() => { vi.advanceTimersByTime(HOLD_MS - 100); });
    expect(onClose).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(200); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("locked audio swaps the folklore label for 'Tap to turn on sound'", () => {
    show({ soundLocked: true });
    expect(screen.getByText("Tap to turn on sound")).toBeDefined();
    expect(screen.queryByText("The keen")).toBeNull();
  });
});
function fakeHub(): { store: AudioHubStore; hub: AudioHub; unlock: ReturnType<typeof vi.fn> } {
  const hub = { ctx: { currentTime: 10 }, out: {} } as unknown as AudioHub;
  let held: AudioHub | null = null;
  const unlock = vi.fn(async () => { held = hub; return hub; });
  return { store: { get: () => held, unlock }, hub, unlock };
}
describe("useSeanceKeen (P33 séance part, the-keen R7.5)", () => {
  it("plays the keen once when audio is already unlocked, and not again on a second trigger", async () => {
    const { store, hub } = fakeHub();
    const stop = vi.fn();
    const schedule = vi.fn(() => stop);
    const { result } = renderHook(() => useSeanceKeen({ sessionId: SID, sound: "full", hub: store, schedule }));
    fireEvent.pointerDown(window);
    await act(async () => { await Promise.resolve(); });
    act(() => result.current.trigger());
    act(() => result.current.trigger());
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(schedule).toHaveBeenCalledWith(hub.ctx, hub.out, keenSpec("full"), 10.05);
    expect(result.current.state.open).toBe(true);
  });
  it("with locked audio it opens and notes the sound is pending, then plays on the next tap while open", async () => {
    const { store } = fakeHub();
    const schedule = vi.fn(() => () => undefined);
    const { result } = renderHook(() => useSeanceKeen({ sessionId: SID, sound: "full", hub: store, schedule }));
    act(() => result.current.trigger());
    expect(schedule).not.toHaveBeenCalled();
    expect(result.current.state).toMatchObject({ open: true, soundPending: true });
    fireEvent.pointerDown(window);
    await act(async () => { await Promise.resolve(); });
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(result.current.state.soundPending).toBe(false);
  });
  it("closing stops the sound, and a later tap plays nothing", async () => {
    const { store } = fakeHub();
    const stop = vi.fn();
    const schedule = vi.fn(() => stop);
    const { result } = renderHook(() => useSeanceKeen({ sessionId: SID, sound: "full", hub: store, schedule }));
    fireEvent.pointerDown(window);
    await act(async () => { await Promise.resolve(); });
    act(() => result.current.trigger());
    act(() => result.current.close());
    expect(stop).toHaveBeenCalledTimes(1);
    expect(result.current.state.open).toBe(false);
  });
  it("Off asks for no unlock and plays nothing", async () => {
    const { store, unlock } = fakeHub();
    const schedule = vi.fn(() => () => undefined);
    const { result } = renderHook(() => useSeanceKeen({ sessionId: SID, sound: "off", hub: store, schedule }));
    fireEvent.pointerDown(window);
    act(() => result.current.trigger());
    expect(unlock).not.toHaveBeenCalled();
    expect(schedule).not.toHaveBeenCalled();
    expect(result.current.state).toMatchObject({ open: true, soundPending: false });
  });
  it("stops listening for taps on unmount", () => {
    const { store, unlock } = fakeHub();
    const { unmount } = renderHook(() => useSeanceKeen({ sessionId: SID, sound: "full", hub: store, schedule: vi.fn() }));
    unmount();
    fireEvent.pointerDown(window);
    expect(unlock).not.toHaveBeenCalled();
  });
});
