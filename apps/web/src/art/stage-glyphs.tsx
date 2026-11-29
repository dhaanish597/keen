// The six glyphs of the stage badges, white on the stage colour, drawn on a 64 unit grid inside a badge of
// radius 30. No uniform, badge, emblem or deity (ui-design, Stage pictograms). Each is one small function.
import type { ReactNode } from "react";
import type { Stage } from "@keen/engine";
import { PLATE } from "./tone.ts";
const W = { stroke: PLATE, strokeWidth: 3.5 } as const;
const F = { fill: PLATE, stroke: "none" } as const;
/** 0: a quiet handset resting on its cradle. */
function Cradle() {
  return (
    <g>
      <rect x="17" y="41" width="30" height="8" rx="3" {...F} />
      <path d="M18 37 C18 25 46 25 46 37" {...W} strokeWidth={6} />
      <circle cx="18" cy="37" r="5" {...F} />
      <circle cx="46" cy="37" r="5" {...F} />
    </g>
  );
}
/** 1 Authority: a rubber stamp. */
function RubberStamp() {
  return (
    <g>
      <rect x="25" y="13" width="14" height="9" rx="4.5" {...F} />
      <rect x="28" y="21" width="8" height="10" {...F} />
      <rect x="18" y="30" width="28" height="8" rx="2.5" {...F} />
      <path d="M17 47 H47" {...W} strokeWidth={4.5} />
    </g>
  );
}
/** 2 Accusation: a pointing finger. */
function Pointing() {
  return (
    <g>
      <rect x="14" y="25" width="17" height="19" rx="4.5" {...F} />
      <rect x="26" y="26" width="24" height="7.5" rx="3.75" {...F} />
      <path d="M32 38 H42 M31 43 H40" stroke="var(--color-stage-2)" strokeWidth={2.5} />
    </g>
  );
}
/** 3 Isolation: a cord cut in two. */
function CutCord() {
  return (
    <g {...W} strokeWidth={5}>
      <path d="M13 41 C21 41 22 30 27 28" />
      <path d="M37 36 C42 34 43 23 51 23" />
      <path d="M29 20 L35 12 M33 44 L36 52" strokeWidth={3} />
    </g>
  );
}
/** 4 Pressure: a gauge with the needle up. No numbers, no clock. */
function Gauge() {
  return (
    <g>
      <path d="M16 42 A17 17 0 1 1 48 42" {...W} />
      <path d="M32 18 V22 M20 24 L23 27 M44 24 L41 27" {...W} strokeWidth={3} />
      <path d="M32 40 L39 27" {...W} strokeWidth={4.5} />
      <circle cx="32" cy="40" r="4" {...F} />
      <path d="M22 50 H42" {...W} strokeWidth={4.5} />
    </g>
  );
}
/** 5 Extraction: an open hand held over a coin. */
function HandOverCoin() {
  return (
    <g>
      <rect x="18" y="13" width="28" height="10" rx="5" {...F} />
      {[19.5, 27, 34.5, 42].map((x) => <rect key={x} x={x - 2.5} y="20" width="5" height="13" rx="2.5" {...F} />)}
      <circle cx="32" cy="46" r="8.5" {...W} />
      <circle cx="32" cy="46" r="3" {...F} />
    </g>
  );
}
const GLYPHS: Readonly<Record<Stage, () => ReactNode>> = {
  0: Cradle, 1: RubberStamp, 2: Pointing, 3: CutCord, 4: Gauge, 5: HandOverCoin,
};
export function StageGlyph({ stage }: Readonly<{ stage: Stage }>) {
  const Glyph = GLYPHS[stage];
  return <Glyph />;
}
