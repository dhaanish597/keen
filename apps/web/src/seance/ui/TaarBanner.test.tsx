import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import { TaarBanner } from "./TaarBanner.tsx";
afterEach(cleanup);
const banner = (taar: { alertId: string; stage: 3 | 4 | 5 } | null, onRendered = vi.fn()) => (
  <I18nProvider lang="en" showPending><TaarBanner taar={taar} nickname="Amma" onRendered={onRendered} /></I18nProvider>
);
describe("TaarBanner (seance-view R6.3, R6.4)", () => {
  it("shows nothing without an alert", () => {
    const { container } = render(banner(null));
    expect(container.textContent).toBe("");
  });
  it("writes the nickname, the stage and the plain label from keys, with no utterance text", () => {
    render(banner({ alertId: "al1", stage: 3 }));
    expect(screen.getByRole("alert").textContent).toBe("Taar. Amma. Stage 3: Told to keep it secret.");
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
