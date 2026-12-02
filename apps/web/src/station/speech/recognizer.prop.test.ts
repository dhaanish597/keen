// bugfix-android-device task 2.2 · bug 2 (Expected 3, 4): for any run of interim, final, list-reset, end and
// aborted-pause events, every non-empty interim that was not followed by a continuing interim or a final is
// emitted as a final exactly once, in order. The expected list comes from the script alone (see `expectedFinals`),
// never from the recogniser.
import { fc, test } from "@fast-check/vitest";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { FakeRecognition } from "../test/fake-recognition.ts";
import { createRecognizer, type RecognizerEvent } from "./recognizer.ts";

/** How an utterance ends: its own final, a new list without one, the recogniser ending, or a pause aborting it. */
type Ending = "final" | "reset" | "end" | "abort";
type Step = "grow" | "revise" | "repeat";
type Utterance = Readonly<{ steps: readonly Step[]; ending: Ending; accumulate: boolean }>;

const utterance = fc.record({
  steps: fc.array(fc.constantFrom<Step>("grow", "revise", "repeat"), { maxLength: 5 }),
  ending: fc.constantFrom<Ending>("final", "reset", "end", "abort"),
  accumulate: fc.boolean(),
});

/** The interim texts of utterance n. Its first word `w<n>x` is unique and never a prefix of another, so no two utterances are alike. */
function interimsOf(n: number, steps: readonly Step[]): readonly string[] {
  let words: readonly string[] = [`w${n}x`];
  const texts: string[] = [];
  steps.forEach((step, i) => {
    if (step === "grow" || words.length === 1) words = [...words, `g${n}x${i}x`];
    else if (step === "revise") words = [...words.slice(0, -1), `r${n}x${i}x`];
    texts.push(words.join(" "));
  });
  return texts;
}
const finalTextOf = (n: number, interims: readonly string[]): string => `${interims.at(-1) ?? `w${n}x`} fin${n}x`;

/** What must be emitted: an own final for a "final" ending, else the last interim, if there was one. Then stop() commits the last. */
function expectedFinals(script: readonly Utterance[]): readonly string[] {
  return script.flatMap((item, n) => {
    const interims = interimsOf(n, item.steps);
    if (item.ending === "final") return [finalTextOf(n, interims)];
    const last = interims.at(-1);
    return last === undefined ? [] : [last];
  });
}

let rec: FakeRecognition;
let events: RecognizerEvent[];
beforeEach(() => {
  vi.useFakeTimers();
  events = [];
});
afterEach(() => vi.useRealTimers());

function play(script: readonly Utterance[]): void {
  const r = createRecognizer({ create: () => (rec = new FakeRecognition()), now: () => 0, onEvent: (e) => events.push(e) });
  r.start("en-IN");
  let index = 0;
  script.forEach((item, n) => {
    const interims = interimsOf(n, item.steps);
    // After a list reset (or a restart) results begin again at 0; otherwise a desktop-style list keeps growing.
    const at = item.accumulate ? index : 0;
    const say = (text: string, final: boolean): void =>
      rec.say([...Array.from({ length: at }, () => ({ text: "earlier", final: true })), { text, final }], at);
    interims.forEach((text) => say(text, false));
    if (item.ending === "final") say(finalTextOf(n, interims), true);
    else if (item.ending === "end") (rec.endNow(), vi.advanceTimersByTime(300));
    else if (item.ending === "abort") (r.pause(), rec.fail("aborted"), rec.endNow(), r.resume());
    index = item.ending === "final" && item.accumulate ? at + 1 : 0;
  });
  r.stop();
  rec.endNow();
}

test.prop([fc.array(utterance, { maxLength: 12 })], { numRuns: 300 })(
  "T2.2 · bug 2 R3-4 an interim that nothing continues or finalises is emitted as a final exactly once, in order",
  (script) => {
    play(script);
    const emitted = events.flatMap((e) => (e.type === "final" ? [e.text] : []));
    expect(emitted).toEqual(expectedFinals(script));
    expect(events.some((e) => e.type === "duplicate")).toBe(false);
  },
);
