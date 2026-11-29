import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import { TaarBanner } from "./TaarBanner.tsx";
afterEach(cleanup);
const banner = (taar: { alertId: string; stage: 0 | 1 | 2 | 3 | 4 | 5 } | null, onRendered = vi.fn()) => (
  <I18nProvider lang="en" showPending><TaarBanner taar={taar} nickname="Amma" onRendered={onRendered} /></I18nProvider>
);
describe("TaarBanner (seance-view R6.3, R6.4)", () => {
  it("shows nothing without an alert", () => {
    const { container } = render(banner(null));
    expect(container.textContent).toBe("");
  });
  it("writes the nickname, the stage and the plain label from keys, with no utterance text", () => {
    render(banner({ alertId: "al1", stage: 3 }));
    const alert = screen.getByRole("alert");
    expect(alert.querySelector("[data-slot=header]")?.textContent).toBe("Taar · Stage 3");
    expect(alert.querySelector("[data-slot=nickname]")?.textContent).toBe("Amma");
    expect(alert.querySelector("[data-slot=label]")?.textContent).toBe("Told to keep it secret");
    expect(alert.querySelectorAll("p")).toHaveLength(2);
  });
  it("names the real stage's plain label for a risk-only taar, never the stage 3 label (L1)", () => {
    const labels = ["Signs of a scam call", "Claiming to be an official", "Making accusations"];
    for (const stage of [0, 1, 2] as const) {
      const { unmount } = render(banner({ alertId: `al${stage}`, stage }));
      const text = screen.getByRole("alert").textContent ?? "";
      expect(text).toContain(labels[stage] as string);
      expect(text).not.toContain("Told to keep it secret");
      if (stage === 0) expect(screen.getByRole("alert").querySelector("[data-slot=header]")?.textContent).toBe("Taar");
      else expect(screen.getByRole("alert").querySelector("[data-slot=header]")?.textContent).toBe(`Taar · Stage ${stage}`);
      unmount();
    }
  });
  it("is a telegram form with its header band in the stage colour, and has at most three lines", () => {
    render(banner({ alertId: "al1", stage: 4 }));
    const form = screen.getByRole("alert");
    expect(form.className).toContain("telegram");
    expect(form.getAttribute("data-tone")).toBe("rust");
    expect(form.querySelector<HTMLElement>("[data-slot=header]")?.style.background).toBe("var(--color-rust)");
    expect(form.querySelectorAll("[data-slot]").length).toBeLessThanOrEqual(3);
  });
  it("is announced once with role=alert and reports the render after commit, once per alert", () => {
    const onRendered = vi.fn();
    const { rerender } = render(banner({ alertId: "al1", stage: 3 }, onRendered));
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(onRendered).toHaveBeenCalledTimes(1);
    expect(onRendered).toHaveBeenCalledWith("al1");
    rerender(banner({ alertId: "al1", stage: 3 }, onRendered));
    expect(onRendered).toHaveBeenCalledTimes(1);
    rerender(banner({ alertId: "al2", stage: 4 }, onRendered));
    expect(onRendered).toHaveBeenCalledTimes(2);
    expect(onRendered).toHaveBeenLastCalledWith("al2");
    expect(screen.getByRole("alert").textContent).toContain("Stage 4");
  });
  it("has no close button and does not remove itself", () => {
    vi.useFakeTimers();
    render(banner({ alertId: "al1", stage: 3 }));
    vi.advanceTimersByTime(10 * 60_000);
    expect(screen.getByRole("alert")).toBeDefined();
    expect(screen.queryByRole("button")).toBeNull();
    vi.useRealTimers();
  });
});
