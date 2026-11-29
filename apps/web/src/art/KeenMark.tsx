import { ArtSvg, type ArtProps } from "./svg.tsx";
import { INK, PLATE, SIGNAL, toneColour } from "./tone.ts";
/** The Keen mark: an operator's headset with one lit jack lamp between the cups. No text. */
export function KeenMark({ size = 40, title, className }: ArtProps) {
  return (
    <ArtSvg viewBox="0 0 64 64" size={size} title={title} className={className}>
      <path d="M11 38 C11 10 53 10 53 38" strokeWidth={5} />
      <rect x="6" y="32" width="12" height="20" rx="5" fill={toneColour("exchange")} />
      <rect x="46" y="32" width="12" height="20" rx="5" fill={toneColour("exchange")} />
      <path d="M52 52 C52 60 44 60 38 60" />
      <circle cx="35" cy="60" r="3" fill={INK} />
      <circle cx="32" cy="30" r="8" fill={SIGNAL} strokeWidth={3.5} />
      <circle cx="29.5" cy="27.5" r="2.2" fill={PLATE} stroke="none" />
    </ArtSvg>
  );
}
/** The wordmark in IM Fell English SC (28 px and up; calm mode swaps it for the heading font, index.css). */
export function KeenWordmark({ size = 32, className }: Readonly<{ size?: number; className?: string }>) {
  return (
    <span className={`font-wordmark leading-none${className ? ` ${className}` : ""}`} style={{ fontSize: Math.max(28, size) }}>
      Keen
    </span>
  );
}
