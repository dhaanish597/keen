// A round enamel badge in the stage colour with a white glyph. Colour is never the only cue: the glyph
// differs per stage, and the caller prints the number and plain label beside it.
import type { Stage } from "@keen/engine";
import { StageGlyph } from "./stage-glyphs.tsx";
import { ArtSvg, type ArtProps } from "./svg.tsx";
import { stageTone, toneColour } from "./tone.ts";
export type StagePictogramProps = ArtProps & Readonly<{ stage: Stage }>;
/** The badge on a 64 unit grid; Board reuses it inside its own <svg>. */
export function StageBadgeShape({ stage }: Readonly<{ stage: Stage }>) {
  return (
    <g data-stage={stage}>
      <circle cx="32" cy="32" r="29.5" fill={toneColour(stageTone(stage))} strokeWidth={3.5} />
      <StageGlyph stage={stage} />
    </g>
  );
}
export function StagePictogram({ stage, size = 64, title, className }: StagePictogramProps) {
  return (
    <ArtSvg viewBox="0 0 64 64" size={size} title={title} className={className} data={{ "data-stage": String(stage) }}>
      <StageBadgeShape stage={stage} />
    </ArtSvg>
  );
}
