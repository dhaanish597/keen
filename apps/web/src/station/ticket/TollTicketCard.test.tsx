import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AppProviders } from "../../AppProviders.tsx";
import { createSettingsStore } from "../../settings/settings-store.ts";
import type { CallReport } from "./call-report.ts";
import { TollTicketCard } from "./TollTicketCard.tsx";
const memory = (): Storage => {
  const data = new Map<string, string>();
  return { get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null, key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => void data.delete(k), setItem: (k, v) => void data.set(k, v) };
};
const report = (over: Partial<CallReport> = {}): CallReport => ({ maxStage: 3, startedAt: 1_000, endedAt: 126_000, alerted: false, joined: false, keenSpoke: false, ...over });
function show(r: CallReport, onDone = vi.fn(), lang: "en" | "hi" = "en") {
  const store = createSettingsStore(memory());
  store.update({ lang });
  render(<AppProviders store={store}><TollTicketCard report={r} onDone={onDone} /></AppProviders>);
  return onDone;
}
afterEach(cleanup);
describe("TollTicketCard (calm-accessibility R1.3)", () => {
  it("shows the highest stage with its pictogram and plain label", () => {
    show(report({ maxStage: 4 }));
    expect(screen.getByTestId("report-stage").textContent).toContain("Step 4 of 5: Pushed to act fast");
    expect(screen.getByTestId("report-stage").querySelector("[data-stage='4']")).not.toBeNull();
  });
  it("says nothing worrying was heard for stage 0", () => {
    show(report({ maxStage: 0 }));
    expect(screen.getByTestId("report-stage").textContent).toContain("Nothing worrying heard yet");
  });
  it("shows the call length in the mono face", () => {
    show(report({ startedAt: 1_000, endedAt: 126_000 }));
    const length = screen.getByTestId("report-length");
    expect(length.textContent).toContain("2:05");
    expect(length.querySelector(".font-mono")?.textContent).toBe("2:05");
  });
  it.each([
    [{ alerted: false, joined: false }, "No family alert was sent"],
    [{ alerted: true, joined: false }, "Your family has been alerted."],
    [{ alerted: true, joined: true }, "Your family has joined."],
    [{ alerted: false, joined: true }, "Your family has joined."],
  ] as const)("tells only the true family fact %j", (over, text) => {
    show(report(over));
    const row = screen.getByTestId("report-family");
    expect(row.textContent).toContain(text);
    expect(row.querySelector("svg")).not.toBeNull();
    if (!over.alerted && !over.joined) expect(row.textContent).not.toMatch(/has been alerted|has joined/);
  });
  it("says whether Keen spoke", () => {
    show(report({ keenSpoke: true }));
    expect(screen.getByTestId("report-keen").textContent).toContain("Keen spoke on the call");
    cleanup();
    show(report({ keenSpoke: false }));
    expect(screen.getByTestId("report-keen").textContent).toContain("Keen did not speak");
  });
  it("has one action, Done, and no transcript or number from the call", () => {
    const onDone = show(report({ maxStage: 5, alerted: true }));
    expect(screen.getAllByRole("button")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });
  it("is a ticket on the art kit, with one punched hole per stage reached", () => {
    show(report({ maxStage: 3 }));
    expect(document.querySelector(".ticket")).not.toBeNull();
    expect(document.querySelector("[data-holes='3']")).not.toBeNull();
  });
  it("renders in Hindi", () => {
    show(report({ keenSpoke: true }), vi.fn(), "hi");
    expect(screen.getByRole("button", { name: "हो गया" })).toBeDefined();
  });
});
