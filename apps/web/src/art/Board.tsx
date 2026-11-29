// The hero illustration: an operator's switchboard plate. Five jack lamps (one per stage) above their
// stage pictograms, a jack under each, and a cord plugged into every jack in `cords`. Used by the
// station's idle screen, Replay and the séance. State comes from the caller; this draws, it decides nothing.
import type { Stage } from "@keen/engine";
import { JackLampShape, type LampState } from "./JackLamp.tsx";
import { StageBadgeShape } from "./StagePictogram.tsx";
import { ArtSvg, type ArtProps } from "./svg.tsx";
import { INK, LINE, PLATE, stageTone, toneColour } from "./tone.ts";
export type BoardLamps = readonly [LampState, LampState, LampState, LampState, LampState];
export type BoardProps = ArtProps & Readonly<{
  /** The state of lamps 1 to 5. Default: all off. */
  lamps?: BoardLamps;
  /** Jacks (1 to 5) with a cord plugged in. */
  cords?: readonly Stage[];
}>;
const OFF: BoardLamps = ["off", "off", "off", "off", "off"];
const STAGES = [1, 2, 3, 4, 5] as const;
const X = (stage: number): number => 52 + 64 * (stage - 1);
/** Lamps 1..stage lit; the current stage rings when `ringing`. Stage 0 leaves every lamp off. */
export function lampsForStage(stage: Stage, ringing = false): BoardLamps {
  return STAGES.map((s): LampState => (s > stage ? "off" : s === stage && ringing ? "ringing" : "lit")) as unknown as BoardLamps;
}
function Rivets() {
  return (
    <g fill={LINE} strokeWidth={2.5}>
      {[[16, 16], [344, 16], [16, 168], [344, 168]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="5" />)}
    </g>
  );
}
function Jack({ stage, state, corded }: Readonly<{ stage: Stage; state: LampState; corded: boolean }>) {
  const x = X(stage);
  const tone = toneColour(stageTone(stage));
  return (
    <g data-jack={stage} data-corded={String(corded)}>
      <g transform={`translate(${x - 22} 16) scale(0.917)`}><JackLampShape state={state} tone={stageTone(stage)} /></g>
      <g transform={`translate(${x - 17} 75) scale(0.53)`}><StageBadgeShape stage={stage} /></g>
      <circle cx={x} cy="138" r="14" fill={LINE} strokeWidth={3.5} />
      <circle cx={x} cy="138" r="6.5" fill={INK} />
      {corded ? (
        <g>
          <path d={`M${x} 168 C${x} 196 ${x + 30} 190 ${x + 34} 218`} strokeWidth={14} />
          <path d={`M${x} 168 C${x} 196 ${x + 30} 190 ${x + 34} 218`} stroke={tone} strokeWidth={7} />
          <rect x={x - 4} y="130" width="8" height="16" rx="3" fill={LINE} strokeWidth={3} />
          <rect x={x - 8} y="144" width="16" height="26" rx="4" fill={tone} strokeWidth={3.5} />
        </g>
      ) : null}
    </g>
  );
}
export function Board({ lamps = OFF, cords = [], size, title, className }: BoardProps) {
  return (
    <ArtSvg viewBox="0 0 360 216" width={size ?? "100%"} height={typeof size === "number" ? (size * 216) / 360 : undefined} title={title} className={className}>
      <rect x="4" y="10" width="352" height="176" rx="16" fill={INK} />
      <rect x="4" y="4" width="352" height="176" rx="16" fill={PLATE} />
      <Rivets />
      {STAGES.map((s) => <Jack key={s} stage={s} state={lamps[s - 1] ?? "off"} corded={cords.includes(s)} />)}
    </ArtSvg>
  );
}
