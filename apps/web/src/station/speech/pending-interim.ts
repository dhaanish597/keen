// The latest interim text of the utterance being heard. Android Chrome often starts a new result list without
// ever sending the earlier text as final (bugfix-android-device, bug 2), so the recogniser keeps it and commits
// it as a final when the list resets, ends, errors or stops. Pure helpers: the recogniser owns the state.
import { normaliseFinal } from "./dedupe.ts";

export type PendingInterim = Readonly<{
  text: string;
  /** The index of the result in the list, so a move to a later or earlier result is seen. */
  index: number;
  confidence: number;
}>;

/** Where a result sits in the list the event carried. */
export type ResultSlot = Readonly<{ index: number; size: number }>;

/** A first word shorter than this only counts as the same word when it matches exactly. */
const MIN_PREFIX = 2;

const firstWord = (text: string): string => normaliseFinal(text).split(" ")[0] ?? "";

/**
 * Whether two texts begin with the same word. A word still being spelled out ("hel", then "hello") counts, so
 * growing and self-revising interims are continuations.
 */
export function sharesFirstWord(a: string, b: string): boolean {
  const x = firstWord(a);
  const y = firstWord(b);
  if (x === "" || y === "") return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= MIN_PREFIX && long.startsWith(short);
}

/**
 * True when `text` is not a continuation of the pending interim: its first word differs, and the result list was
 * reset (a one-result list) or the result index moved on without a final. A different first word at the same later
 * index of a longer list is the recogniser revising itself, not a new utterance.
 */
export function startsNewUtterance(pending: PendingInterim, text: string, slot: ResultSlot): boolean {
  if (sharesFirstWord(pending.text, text)) return false;
  return slot.index !== pending.index || slot.size === 1;
}
