// Does a text end inside a possible number? The hold-back (D15) waits only for such texts.
// The digit-word lists stay in the engine: this asks the engine's own redaction, so there is one
// list. A text ends in a digit unit when a run of digits placed right after it joins its tail.
import { redact, redactWindow } from "@keen/engine";
/** Six digit units, the minimum run the engine redacts. */
const PROBE = "1 2 3 4 5 6";
export function endsInDigitUnit(text: string): boolean {
  if (text.trim() === "") return false;
  const [joined] = redactWindow([text, PROBE]);
  return joined !== undefined && joined !== redact(text);
}
