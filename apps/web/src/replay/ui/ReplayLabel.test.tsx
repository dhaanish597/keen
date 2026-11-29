import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import { ReplayLabel } from "./ReplayLabel.tsx";
afterEach(cleanup);
const show = (compact?: boolean) => render(<I18nProvider lang="en" showPending><ReplayLabel {...(compact === undefined ? {} : { compact })} /></I18nProvider>);
describe("ReplayLabel banner", () => {
  it("is a bold banner plate with the label at 18 px or more", () => {
    show();
    const label = screen.getByTestId("replay-label");
    expect(label.textContent).toContain("Replay: real engine, recorded call");
    expect(label.querySelector(".plate")).not.toBeNull();
    expect(label.querySelector("#replay-label-text")?.className).toMatch(/text-(lg|xl|2xl)/);
    expect(label.textContent).toContain("A written practice call, spoken by your browser.");
  });
  it("drops the second line when compact, and keeps the label", () => {
    show(true);
    const label = screen.getByTestId("replay-label");
    expect(label.textContent).toContain("Replay: real engine, recorded call");
    expect(label.textContent).not.toContain("spoken by your browser");
  });
});
