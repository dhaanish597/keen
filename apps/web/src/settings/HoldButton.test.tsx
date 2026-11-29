import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider.tsx";
import { HoldButton } from "./HoldButton.tsx";

beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const show = (onComplete = vi.fn(), disabled = false) =>
  render(<I18nProvider lang="en" showPending><HoldButton labelKey="settings.remove.hold" hintKey="settings.remove.hint" onComplete={onComplete} disabled={disabled} /></I18nProvider>);
const button = () => screen.getByRole("button", { name: /Hold for 2 seconds/ });
const rim = () => document.querySelector("button rect") as SVGRectElement;

describe("HoldButton as a danger plate whose rim fills (lane Y)", () => {
  it("is a danger plate, 2 s hold, and the rim starts empty", () => {
    show();
    expect(button().className).toContain("btn-plate");
    expect(button().className).toContain("plate-danger");
    expect(rim().getAttribute("stroke-dasharray")).toBe("0 100");
    expect(button().getAttribute("data-progress")).toBe("0");
  });
  it("fills the rim and says Keep holding while the hold lasts, and does nothing if let go early", async () => {
    const done = vi.fn();
    show(done);
    fireEvent.pointerDown(button());
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    const filled = Number(button().getAttribute("data-progress"));
    expect(filled).toBeGreaterThan(30);
    expect(filled).toBeLessThan(70);
    expect(rim().getAttribute("stroke-dasharray")).toBe(`${filled} 100`);
    expect(screen.getByText("Keep holding")).toBeDefined();
    fireEvent.pointerUp(button());
    expect(done).not.toHaveBeenCalled();
    expect(button().getAttribute("data-progress")).toBe("0");
    expect(screen.queryByText("Keep holding")).toBeNull();
  });
  it("completes once after 2 seconds", async () => {
    const done = vi.fn();
    show(done);
    fireEvent.pointerDown(button());
    await act(async () => { await vi.advanceTimersByTimeAsync(2_200); });
    fireEvent.pointerUp(button());
    expect(done).toHaveBeenCalledTimes(1);
  });
  it("does not start when disabled, and the rim is decorative", () => {
    show(vi.fn(), true);
    expect((button() as HTMLButtonElement).disabled).toBe(true);
    expect(rim().closest("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
});
