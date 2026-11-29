import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AMBIENT_LIMITS, atmosphereFor } from "../core/atmosphere.ts";
import { Atmosphere } from "./Atmosphere.tsx";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const night = { calm: false, reducedMotion: false };
const layers = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("[data-layer]")];
function setHidden(hidden: boolean): void {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
  document.dispatchEvent(new Event("visibilitychange"));
}
describe("Atmosphere (seance-view R8.1 to R8.4)", () => {
  it("renders nothing at stage 0", () => {
    const { container } = render(<Atmosphere atmosphere={atmosphereFor(0, night)} />);
    expect(layers(container)).toEqual([]);
  });
  it("renders the layers atmosphereFor asks for, hidden from assistive technology, with its opacity and loop", () => {
    const { container } = render(<Atmosphere atmosphere={atmosphereFor(3, night)} />);
    expect(layers(container).map((l) => l.dataset.layer)).toEqual(["grain", "vignette", "fog"]);
    for (const layer of layers(container)) {
      expect(Number(layer.style.opacity)).toBeLessThanOrEqual(AMBIENT_LIMITS.maxOpacity);
      expect(Number.parseFloat(layer.style.animationDuration)).toBeGreaterThanOrEqual(AMBIENT_LIMITS.minLoopS);
    }
    expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });
  it("calm mode and reduced motion leave no layer", () => {
    for (const opts of [{ calm: true, reducedMotion: false }, { calm: false, reducedMotion: true }]) {
      const { container, unmount } = render(<Atmosphere atmosphere={atmosphereFor(5, opts)} />);
      expect(layers(container)).toEqual([]);
      unmount();
    }
  });
  it("pauses the layers while the page is hidden and resumes when it is visible", () => {
    const { container } = render(<Atmosphere atmosphere={atmosphereFor(3, night)} />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.dataset.paused).toBe("false");
    act(() => setHidden(true));
    expect(root.dataset.paused).toBe("true");
    act(() => setHidden(false));
    expect(root.dataset.paused).toBe("false");
  });
  it("makes no sound: no AudioContext, no audio element", () => {
    const AudioContext = vi.fn();
    vi.stubGlobal("AudioContext", AudioContext);
    const { container } = render(<Atmosphere atmosphere={atmosphereFor(5, night)} />);
    expect(AudioContext).not.toHaveBeenCalled();
    expect(container.querySelector("audio, video")).toBeNull();
  });
  it("never takes pointer events or focus", () => {
    const { container } = render(<Atmosphere atmosphere={atmosphereFor(3, night)} />);
    expect(container.firstElementChild?.className).toContain("pointer-events-none");
    expect(container.querySelectorAll("[tabindex], button, a")).toHaveLength(0);
  });
});
