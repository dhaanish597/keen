// A rubber stamp: a double ring turned -6 degrees. The words are passed in, already translated.
import { toneColour, type Tone } from "./tone.ts";
export type StampProps = Readonly<{ text: string; tone?: Tone; className?: string }>;
export function Stamp({ text, tone = "danger", className }: StampProps) {
  return (
    <span className={`stamp${className ? ` ${className}` : ""}`} style={{ color: toneColour(tone) }} data-tone={tone}>
      {text}
    </span>
  );
}
