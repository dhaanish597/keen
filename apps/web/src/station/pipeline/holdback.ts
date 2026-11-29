// The hold-back (D15, P32): a text that ends inside a number waits for the next final, or 2 s,
// so a number split across finals is redacted as one. Pure: time comes in, nothing is stored.
//
// Two things keep a number from escaping in pieces:
//  - `held` is a short chain. While each new text also ends in a digit unit, it is added to the
//    chain, and the whole chain is redacted together when the chain ends (or reaches MAX_CHAIN).
//  - `tail` remembers the last released texts that end in a digit unit. The next text is
//    redacted with them as context and only its own part is released, so a text released by the
//    timer cannot be completed by a later final.
import { redact, redactWindow } from "@keen/engine";
import { endsInDigitUnit } from "./ends-in-digit.ts";

/** A masked, unredacted final on the device. After release, `text` is the redacted text. */
export type Raw = Readonly<{ id: string; t: number; text: string }>;
export type HoldState = Readonly<{ held: readonly Raw[]; tail: readonly string[] }>;
export type HoldOut = Readonly<{
  state: HoldState;
  /** Redacted, safe to send, oldest first. */
  release: readonly Raw[];
  /** When to call `holdOnTimer`, or null when nothing is held. */
  timerAt: number | null;
}>;

export const HOLD_MS = 2_000;
export const MAX_CHAIN = 4;
export const EMPTY_HOLD: HoldState = { held: [], tail: [] };

function redactedWith(tail: readonly string[], items: readonly Raw[]): readonly Raw[] {
  const out = redactWindow([...tail, ...items.map((item) => item.text)]);
  return items.map((item, index) => ({ ...item, text: out[tail.length + index] ?? redact(item.text) }));
}

/** The released texts at the end that still end in a digit unit: context for the next final. */
function chainTail(previous: readonly string[], released: readonly Raw[]): readonly string[] {
  const all = [...previous, ...released.map((item) => item.text)];
  const chain: string[] = [];
  for (let i = all.length - 1; i >= 0 && chain.length < MAX_CHAIN; i -= 1) {
    const text = all[i];
    if (text === undefined || !endsInDigitUnit(text)) break;
    chain.unshift(text);
  }
  return chain;
}

const timerFor = (held: readonly Raw[]): number | null => {
  const last = held.at(-1);
  return last === undefined ? null : last.t + HOLD_MS;
};

export function holdOnFinal(state: HoldState, u: Raw): HoldOut {
  const items = redactedWith(state.tail, [...state.held, u]);
  const last = items.at(-1) ?? u;
  if (!endsInDigitUnit(last.text)) return { state: EMPTY_HOLD, release: items, timerAt: null };
  if (items.length <= MAX_CHAIN) {
    return { state: { held: items, tail: state.tail }, release: [], timerAt: timerFor(items) };
  }
  const release = items.slice(0, -1);
  return { state: { held: [last], tail: chainTail(state.tail, release) }, release, timerAt: timerFor([last]) };
}

export function holdOnTimer(state: HoldState, now: number): HoldOut {
  const due = timerFor(state.held);
  if (due === null || now < due) return { state, release: [], timerAt: due };
  const release = redactedWith(state.tail, state.held);
  return { state: { held: [], tail: chainTail(state.tail, release) }, release, timerAt: null };
}
