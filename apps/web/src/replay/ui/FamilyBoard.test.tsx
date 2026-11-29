import type { Stage } from "@keen/engine";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AppProviders } from "../../AppProviders.tsx";
import { createSettingsStore } from "../../settings/settings-store.ts";
import { memoryStorage } from "../../station/test/fakes.ts";
import { FamilyBoard } from "./FamilyBoard.tsx";
afterEach(cleanup);
function show(stage: Stage, over: { notified?: boolean; joined?: boolean; calm?: boolean } = {}) {
  const store = createSettingsStore(memoryStorage());
  store.update({ lang: "en", sound: "off", calm: over.calm ?? false });
  return render(<AppProviders store={store}><FamilyBoard stage={stage} notified={over.notified ?? false} joined={over.joined ?? false} /></AppProviders>);
}
const lamps = (): string[] => [...document.querySelectorAll("[data-jack] [data-lamp]")].map((l) => l.getAttribute("data-lamp") ?? "");
describe("FamilyBoard", () => {
  it("lights one more lamp per stage, with the plain label and the folklore name under it", () => {
    show(2);
    expect(lamps()).toEqual(["lit", "lit", "off", "off", "off"]);
    expect(screen.getByTestId("family-stage").textContent).toContain("Step 2 of 5: Making accusations");
    expect(screen.getByTestId("family-stage").querySelector("[data-folklore]")?.textContent).toBe("Accusation");
  });
  it("leaves every lamp off at stage 0 and names no folklore", () => {
    show(0);
    expect(lamps()).toEqual(["off", "off", "off", "off", "off"]);
    expect(document.querySelector("[data-folklore]")).toBeNull();
  });
  it("adds grain at stage 2, the vignette and ringing at stage 3, never above 8% opacity", () => {
    show(2);
    expect(document.querySelector('[data-layer="grain"]')).not.toBeNull();
    expect(document.querySelector('[data-layer="vignette"]')).toBeNull();
    cleanup();
    show(3);
    const vignette = document.querySelector('[data-layer="vignette"]') as HTMLElement;
    expect(Number(vignette.style.opacity)).toBeLessThanOrEqual(0.08);
    expect(lamps()[2]).toBe("ringing");
  });
  it("has no layers and no ringing in calm mode", () => {
    show(4, { calm: true });
    expect(document.querySelector("[data-layer]")).toBeNull();
    expect(lamps()).toEqual(["lit", "lit", "lit", "lit", "off"]);
  });
  it("shows the guardian jack only as the room reports it", () => {
    show(3);
    expect(screen.getByTestId("family-presence").getAttribute("data-state")).toBe("off");
    expect(screen.getByTestId("family-presence").textContent).toBe("Family not alerted yet");
    cleanup();
    show(3, { notified: true });
    expect(screen.getByTestId("family-presence").getAttribute("data-state")).toBe("ringing");
    expect(screen.getByTestId("family-presence").textContent).toBe("Family alerted");
    cleanup();
    show(3, { notified: true, joined: true });
    expect(screen.getByTestId("family-presence").textContent).toBe("Family has joined");
    expect(document.querySelector('[data-seated="true"]')).not.toBeNull();
    expect(document.querySelector('[data-jack="3"]')?.getAttribute("data-corded")).toBe("true");
  });
});
