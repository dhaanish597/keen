import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import { HangupButton, type HangupButtonProps } from "./HangupButton.tsx";
afterEach(cleanup);
const props = (over: Partial<HangupButtonProps> = {}): HangupButtonProps =>
  ({ nickname: "Amma", status: "idle", availability: "ready", onPress: () => undefined, ...over });
const show = (over: Partial<HangupButtonProps> = {}) =>
  render(<I18nProvider lang="en" showPending><HangupButton {...props(over)} /></I18nProvider>);
const button = () => screen.getByRole("button", { name: "Hang up now" });
describe("HangupButton (seance-view R7.1 to R7.5)", () => {
  it("is a danger plate button at least 64 px high with the handset pictogram, labelled Hang up now", () => {
    show();
    expect(button().style.minHeight).toBe("64px");
    expect(button().className).toContain("btn-plate");
    expect(button().className).toContain("plate-danger");
    expect(button().querySelector("svg[aria-hidden='true']")).not.toBeNull();
    expect(button().getAttribute("aria-disabled")).toBeNull();
  });
  it("presses once per click", () => {
    const onPress = vi.fn();
    show({ onPress });
    fireEvent.click(button());
    expect(onPress).toHaveBeenCalledTimes(1);
  });
  it("is disabled with 'cannot be sent' while the socket is not open, and does not press", () => {
    const onPress = vi.fn();
    show({ availability: "offline", onPress });
    expect(button().getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("Not connected right now, so this cannot be sent.")).toBeDefined();
    fireEvent.click(button());
    expect(onPress).not.toHaveBeenCalled();
  });
  it("is disabled with a wait note inside the 10 s cooldown", () => {
    const onPress = vi.fn();
    show({ availability: "wait", onPress });
    expect(button().getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("Please wait a few seconds before sending this again.")).toBeDefined();
    fireEvent.click(button());
    expect(onPress).not.toHaveBeenCalled();
  });
  it("writes sent, then seen, then unconfirmed under the button, using the nickname, as plain text", () => {
    const { rerender } = show({ status: "sent", availability: "wait" });
    const note = screen.getByText("Sent. Keen is asking Amma to hang up.");
    expect(note.getAttribute("role")).toBeNull();
    expect(note.getAttribute("aria-live")).toBeNull();
    const next = (status: HangupButtonProps["status"]) => rerender(<I18nProvider lang="en" showPending><HangupButton {...props({ status, availability: "wait" })} /></I18nProvider>);
    next("seen");
    expect(screen.getByText("Keen showed Amma your message.")).toBeDefined();
    next("unconfirmed");
    expect(document.body.textContent).toMatch(/has not heard back from the station yet/);
    expect(document.querySelectorAll('[aria-live], [role="status"]')).toHaveLength(0);
  });
  it("never says the call ended or that anyone hung up", () => {
    show({ status: "seen", availability: "wait" });
    expect(document.body.textContent).not.toMatch(/hung up|call ended|disconnected/i);
  });
});
