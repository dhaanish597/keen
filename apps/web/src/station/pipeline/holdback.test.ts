import { describe, expect, it } from "vitest";
import { EMPTY_HOLD, HOLD_MS, MAX_CHAIN, holdOnFinal, holdOnTimer, secretGuard, type HoldState, type Raw } from "./holdback.ts";
const raw = (n: number, text: string, t = n * 100): Raw => ({ id: `u${n}`, t, text });
const texts = (items: readonly Raw[]): readonly string[] => items.map((item) => item.text);
describe("holdOnFinal", () => {
  it("releases a text that does not end in a number at once, redacted", () => {
    const out = holdOnFinal(EMPTY_HOLD, raw(1, "your pan is ABCDE1234F please wait"));
    expect(texts(out.release)).toEqual(["your pan is [PAN] please wait"]);
    expect(out.state).toEqual(EMPTY_HOLD);
    expect(out.timerAt).toBeNull();
  });
  it("holds a text that ends in digits and asks for a timer 2 s later", () => {
    const out = holdOnFinal(EMPTY_HOLD, raw(1, "my number is 98765", 1_000));
    expect(out.release).toEqual([]);
    expect(out.state.held).toHaveLength(1);
    expect(out.timerAt).toBe(1_000 + HOLD_MS);
  });
  it("redacts a number split across two finals together and releases both", () => {
    const first = holdOnFinal(EMPTY_HOLD, raw(1, "my number is 98765"));
    const second = holdOnFinal(first.state, raw(2, "43210 thank you"));
    expect(texts(second.release).join(" ")).not.toMatch(/\d{5}/);
    expect(second.release.map((item) => item.id)).toEqual(["u1", "u2"]);
    expect(second.state.held).toEqual([]);
  });
  it("keeps holding while each next text also ends in digits, up to the chain limit", () => {
    let state: HoldState = EMPTY_HOLD;
    let released = 0;
    for (let n = 1; n <= MAX_CHAIN + 2; n += 1) {
      const out = holdOnFinal(state, raw(n, `group ${n} is 12`));
      released += out.release.length;
      state = out.state;
    }
    expect(state.held.length).toBeLessThanOrEqual(MAX_CHAIN);
    expect(released).toBeGreaterThan(0);
  });
  it("redacts the next text against a number released by the timer", () => {
    const held = holdOnFinal(EMPTY_HOLD, raw(1, "my number is 987", 0));
    const timed = holdOnTimer(held.state, HOLD_MS);
    expect(texts(timed.release)).toEqual(["my number is 987"]);
    const next = holdOnFinal(timed.state, raw(2, "654 and then", 5_000));
    expect(texts(next.release)).toEqual(["[NUM] and then"]);
  });
});
describe("holdOnTimer", () => {
  it("does nothing while the 2 s have not passed or nothing is held", () => {
    expect(holdOnTimer(EMPTY_HOLD, 99_999).release).toEqual([]);
    const held = holdOnFinal(EMPTY_HOLD, raw(1, "call 12", 1_000));
    const early = holdOnTimer(held.state, 1_000 + HOLD_MS - 1);
    expect(early.release).toEqual([]);
    expect(early.state).toBe(held.state);
    expect(early.timerAt).toBe(1_000 + HOLD_MS);
  });
  it("releases the held text alone, redacted, at 2 s", () => {
    const held = holdOnFinal(EMPTY_HOLD, raw(1, "call 12", 1_000));
    const out = holdOnTimer(held.state, 1_000 + HOLD_MS);
    expect(texts(out.release)).toEqual(["call 12"]);
    expect(out.state.held).toEqual([]);
    expect(out.timerAt).toBeNull();
  });
});

describe("hold-back with a multi-word secret (bugfix-secret-word-mask, Expected 4)", () => {
  const guard = secretGuard(["blue mango"]);
  it("holds a final that ends with the first word, then masks the pair before releasing", () => {
    const first = holdOnFinal(EMPTY_HOLD, raw(1, "it is blue", 1_000), guard);
    expect(first.release).toEqual([]);
    expect(first.timerAt).toBe(1_000 + HOLD_MS);
    const second = holdOnFinal(first.state, raw(2, "mango please", 1_500), guard);
    expect(texts(second.release)).toEqual(["it is [WORD]", "please"]);
    expect(second.state.held).toEqual([]);
  });
  it("releases the held first half after 2 s, and masks the second half with it as context", () => {
    const first = holdOnFinal(EMPTY_HOLD, raw(1, "it is blue", 1_000), guard);
    const timer = holdOnTimer(first.state, 1_000 + HOLD_MS, guard);
    expect(texts(timer.release)).toEqual(["it is blue"]);
    const second = holdOnFinal(timer.state, raw(2, "mango please", 4_000), guard);
    expect(texts(second.release)).toEqual(["[WORD] please"]);
  });
  it("still redacts numbers, and does not hold a final that ends with a lone second word", () => {
    expect(texts(holdOnFinal(EMPTY_HOLD, raw(1, "my pan is ABCDE1234F", 0), guard).release)).toEqual(["my pan is [PAN]"]);
    expect(holdOnFinal(EMPTY_HOLD, raw(2, "it is mango", 0), guard).release).toHaveLength(1);
  });
  it("holds a final that ends in a number the way it did before", () => {
    expect(holdOnFinal(EMPTY_HOLD, raw(1, "call me on 987", 0), guard).release).toEqual([]);
  });
});
