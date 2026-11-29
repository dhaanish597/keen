// calm-accessibility 1.4 · R7.1: `useReducedMotion` feeds the plan, and a change applies at once.
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMotionPlan } from "./useMotionPlan.ts";
type Listener = (e: { matches: boolean }) => void;
function stubMedia(initial: boolean): (matches: boolean) => void {
  const listeners = new Set<Listener>();
  vi.stubGlobal("matchMedia", () => ({
    matches: initial,
    addEventListener: (_: string, l: Listener) => listeners.add(l),
    removeEventListener: (_: string, l: Listener) => listeners.delete(l),
  }));
  return (matches) => listeners.forEach((l) => l({ matches }));
}
afterEach(() => vi.unstubAllGlobals());
describe("useMotionPlan", () => {
  it("is moving in night mode without the reduced-motion setting", () => {
    stubMedia(false);
    expect(renderHook(() => useMotionPlan(3, "guardian")).result.current).toMatchObject({ ambient: true, maxAnimated: 3 });
  });
  it("is still when the system asks for less motion, and follows a change while open", () => {
    const fire = stubMedia(false);
    const { result } = renderHook(() => useMotionPlan(3, "guardian"));
    act(() => fire(true));
    expect(result.current).toEqual({ ambient: false, transitionMs: 0, maxAnimated: 0, maxFlashHz: 0 });
  });
});
