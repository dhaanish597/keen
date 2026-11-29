import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AppProviders } from "../AppProviders.tsx";
import { createSettingsStore } from "../settings/settings-store.ts";
import { ASKING_STEPS, SETUP_STEPS, type SetupStep } from "./steps.ts";
import { ForWhomStep } from "./ForWhomStep.tsx";
import { StepFrame } from "./StepFrame.tsx";
const memory = (): Storage => {
  const data = new Map<string, string>();
  return { get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null, key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => void data.delete(k), setItem: (k, v) => void data.set(k, v) };
};
const wrap = (node: React.ReactNode) => render(<AppProviders store={createSettingsStore(memory())}>{node}</AppProviders>);
afterEach(cleanup);
describe("step header lamps (S2)", () => {
  it.each(SETUP_STEPS.filter((s): s is Exclude<SetupStep, "done"> => s !== "done"))("lights one lamp per step up to %s", (step) => {
    wrap(<StepFrame step={step} titleKey="setup.language.title">x</StepFrame>);
    const lamps = [...document.querySelectorAll("[data-testid='step-lamps'] svg")];
    expect(lamps).toHaveLength(ASKING_STEPS);
    const lit = lamps.filter((l) => l.getAttribute("data-state") === "lit").length;
    expect(lit).toBe(SETUP_STEPS.indexOf(step) + 1);
  });
  it("keeps the step text for screen readers, at 18 px or more, and hides the lamps from them", () => {
    wrap(<StepFrame step="nickname" titleKey="setup.nickname.title">x</StepFrame>);
    const text = screen.getByText("Step 3 of 6");
    expect(text.className).toContain("text-[18px]");
    expect(document.querySelector("[data-testid='step-lamps'] [aria-hidden='true']")).not.toBeNull();
  });
  it("shows no lamps on the closing screen", () => {
    wrap(<StepFrame step="done" titleKey="setup.done.title">x</StepFrame>);
    expect(document.querySelector("[data-testid='step-lamps']")).toBeNull();
  });
});
describe("for-whom choices", () => {
  it("are two big plates with a pictogram each, and still choose", () => {
    const onChoose = vi.fn();
    wrap(<ForWhomStep onChoose={onChoose} onSkip={() => undefined} />);
    for (const name of ["A parent", "Me"]) {
      const plate = screen.getByRole("button", { name });
      expect(plate.classList.contains("plate")).toBe(true);
      expect(plate.querySelector("svg")).not.toBeNull();
    }
    fireEvent.click(screen.getByRole("button", { name: "A parent" }));
    expect(onChoose).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Me" }));
    expect(onChoose).toHaveBeenCalledWith(false);
  });
});
