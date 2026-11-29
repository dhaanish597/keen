import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import { RiskPanel } from "./RiskPanel.tsx";
afterEach(cleanup);
const show = (risk: number | null, explanation: readonly string[], stage: 0 | 1 | 2 | 3 | 4 | 5 = 0) =>
  render(<I18nProvider lang="en" showPending><RiskPanel risk={risk} stage={stage} explanation={explanation as never} /></I18nProvider>);
describe("RiskPanel (seance-view R4.3)", () => {
  it("shows the risk as text with a band word", () => {
    show(35, ["explain.none"]);
    expect(screen.getByText("Risk 35 of 100")).toBeDefined();
    expect(screen.getByText("Low")).toBeDefined();
  });
  it.each([[49, "Low"], [50, "Raised"], [69, "Raised"], [70, "High"], [100, "High"]])("risk %i reads %s", (risk, band) => {
    show(risk, []);
    expect(screen.getByText(band)).toBeDefined();
  });
  it("translates the verdict's explanation keys into uncertain wording and never shows a raw key", () => {
    show(80, ["explain.combo.authority_payment", "explain.signal.urgency_threat"]);
    expect(screen.getByText(/often happens in scam calls/)).toBeDefined();
    expect(screen.getByText("The caller is pushing to act fast.")).toBeDefined();
    expect(document.body.textContent).not.toMatch(/explain\./);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });
  it("shows at most three lines", () => {
    show(80, ["explain.none", "explain.legit", "explain.signal.accusation", "explain.signal.remote_access"]);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });
  it("is a plate in the stage colour with the stage pictogram, number and plain label (not the percentage alone)", () => {
    const { container } = show(62, [], 3);
    const plate = container.querySelector("section") as HTMLElement;
    expect(plate.className).toContain("plate-amber");
    expect(plate.querySelector("svg[data-stage='3']")).not.toBeNull();
    expect(screen.getByText("Stage 3 of 5")).toBeDefined();
    expect(screen.getByText("Told to keep it secret")).toBeDefined();
    expect(screen.getByText("Risk 62 of 100")).toBeDefined();
  });
  it("draws the risk as a bar as wide as the risk, hidden from assistive technology", () => {
    const { container } = show(62, []);
    const bar = container.querySelector("[data-risk-bar]") as HTMLElement;
    expect(bar.getAttribute("aria-hidden")).toBe("true");
    expect((bar.firstElementChild as HTMLElement).style.width).toBe("62%");
  });
  it("stage 0 is a plain plate with no stage line", () => {
    const { container } = show(12, [], 0);
    expect((container.querySelector("section") as HTMLElement).className).not.toMatch(/plate-(exchange|teal|amber|rust|danger)/);
    expect(screen.queryByText(/of 5/)).toBeNull();
  });
  it("shows nothing before the first verdict", () => {
    const { container } = show(null, []);
    expect(container.textContent).toBe("");
  });
});
