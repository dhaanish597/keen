// A jack lamp is a guardian's presence or a reached stage. off: a line-coloured lens with a dashed ink rim;
// lit: signal yellow with an ink rim and a small highlight; ringing: lit, with a glow that breathes at
// 0.5 Hz (enamel.css; it stops under prefers-reduced-motion and in calm mode).
import { ArtSvg, type ArtProps } from "./svg.tsx";
import { INK, LINE, PLATE, SIGNAL, toneColour, type Tone } from "./tone.ts";
export type LampState = "off" | "lit" | "ringing";
export type JackLampProps = ArtProps & Readonly<{ state?: LampState; tone?: Tone }>;
/** The lamp drawn on a 48 unit grid; Board reuses it inside its own <svg>. */
export function JackLampShape({ state = "off", tone = "exchange" }: Readonly<{ state?: LampState; tone?: Tone }>) {
  const lit = state !== "off";
  return (
    <g data-lamp={state}>
      <circle className="jack-glow" cx="24" cy="24" r="22.5" fill={SIGNAL} stroke="none" />
      <circle cx="24" cy="24" r="19" fill={lit ? toneColour(tone) : PLATE} strokeWidth={3} />
      <circle cx="24" cy="24" r="12" fill={lit ? SIGNAL : LINE} strokeWidth={3} strokeDasharray={lit ? undefined : "4 4"} stroke={INK} />
      {lit ? <circle cx="20" cy="20" r="3.2" fill={PLATE} stroke="none" /> : null}
    </g>
  );
}
export function JackLamp({ state = "off", tone = "exchange", size = 48, title, className }: JackLampProps) {
  const classes = `${state === "ringing" ? "jack-ringing" : ""}${className ? ` ${className}` : ""}`.trim();
  return (
    <ArtSvg viewBox="0 0 48 48" size={size} title={title} {...(classes ? { className: classes } : {})} data={{ "data-state": state }}>
      <JackLampShape state={state} tone={tone} />
    </ArtSvg>
  );
}
