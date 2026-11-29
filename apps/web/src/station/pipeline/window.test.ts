import { describe, expect, it } from "vitest";
import { WINDOW_SIZE, pushReleased } from "./window.ts";
const u = (n: number) => ({ id: `u${n}`, t: n, text: `text ${n}` });
describe("pushReleased", () => {
  it("keeps the last 6, oldest first, and does not edit its input", () => {
    const start = [u(1), u(2), u(3), u(4), u(5)] as const;
    const next = pushReleased(start, [u(6), u(7), u(8)]);
    expect(WINDOW_SIZE).toBe(6);
    expect(next.map((x) => x.id)).toEqual(["u3", "u4", "u5", "u6", "u7", "u8"]);
    expect(start).toHaveLength(5);
  });
  it("adds nothing for an empty release", () => {
    expect(pushReleased([u(1)], [])).toEqual([u(1)]);
  });
});
