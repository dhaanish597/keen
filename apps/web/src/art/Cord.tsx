// A thick patch cord with a plug. seated = the plug is in the jack (a guardian has joined). The plug
// lifts when it is not seated and settles in 400 ms with one small overshoot (enamel.css).
import { ArtSvg, type ArtProps } from "./svg.tsx";
import { INK, LINE, toneColour, type Tone } from "./tone.ts";
export type CordProps = ArtProps & Readonly<{ seated?: boolean; tone?: Tone }>;
/** The plug on a 120 x 180 grid, ferrule at (96, 108) and tip toward the jack at (96, 150). */
export function PlugShape({ tone }: Readonly<{ tone: Tone }>) {
  return (
    <g className="cord-plug">
      <rect x="88" y="108" width="16" height="28" rx="4" fill={toneColour(tone)} strokeWidth={3.5} />
      <rect x="92" y="136" width="8" height="18" rx="3" fill={LINE} strokeWidth={3.5} />
    </g>
  );
}
export function Cord({ seated = false, tone = "exchange", size = 120, title, className }: CordProps) {
  return (
    <ArtSvg viewBox="0 0 120 180" width={size} height={typeof size === "number" ? (size * 3) / 2 : undefined} title={title} className={className} data={{ "data-seated": String(seated) }}>
      <circle cx="96" cy="150" r="18" fill={LINE} strokeWidth={3.5} />
      <circle cx="96" cy="150" r="8" fill={INK} />
      <path d="M14 -4 C14 70 90 40 96 112" strokeWidth={16} />
      <path d="M14 -4 C14 70 90 40 96 112" stroke={toneColour(tone)} strokeWidth={9} />
      <PlugShape tone={tone} />
    </ArtSvg>
  );
}
