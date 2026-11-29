// Art for /settings (lane Y): the hero (a small control panel with three sliders), a key for the secret
// word, and the three sound levels for the Sound plates. Same vocabulary as the art kit.
import { ArtSvg, type ArtProps } from "./svg.tsx";
import { CREAM, INK, LINE, PLATE, SIGNAL, toneColour } from "./tone.ts";

const KNOBS = [{ y: 34, x: 62 }, { y: 62, x: 134 }, { y: 90, x: 98 }] as const;

/** A control panel: three sliders with yellow knobs and a gear in the corner. Decorative. */
export function SettingsHero({ size = 180, className }: ArtProps) {
  return (
    <ArtSvg viewBox="0 0 200 124" width={size} height={typeof size === "number" ? (size * 124) / 200 : undefined} className={className} strokeWidth={4}>
      <rect x="4" y="6" width="192" height="112" rx="14" fill={PLATE} />
      <path d="M4 112 H196" stroke={INK} strokeWidth={10} />
      {KNOBS.map(({ x, y }) => (
        <g key={y}>
          <rect x="22" y={y - 7} width="128" height="14" rx="7" fill={LINE} strokeWidth={3.5} />
          <circle cx={x} cy={y} r="13" fill={SIGNAL} strokeWidth={3.5} />
        </g>
      ))}
      <circle cx="172" cy="38" r="9" fill={toneColour("exchange")} strokeWidth={3.5} />
      <circle cx="172" cy="38" r="3" fill={CREAM} stroke="none" />
      {[16, 172].map((cx) => <circle key={cx} cx={cx} cy="16" r="4" fill={LINE} strokeWidth={2.5} />)}
    </ArtSvg>
  );
}

/** A key, for the secret word. Same 48 unit grid and `currentColor` as the art kit's pictos. */
export function KeyPicto({ size = 40, className }: ArtProps) {
  return (
    <ArtSvg viewBox="0 0 48 48" size={size} className={className} strokeWidth={3.5}>
      <g stroke="currentColor">
        <circle cx="16" cy="24" r="10" />
        <circle cx="16" cy="24" r="3" fill="currentColor" />
        <path d="M26 24 H44 M37 24 V32 M44 24 V30" />
      </g>
    </ArtSvg>
  );
}

export type SoundLevel = "calm" | "full" | "off";

/** A speaker with one wave (calm), two waves (full) or a cross (off). */
export function SoundLevelPicto({ level, size = 40, className }: ArtProps & Readonly<{ level: SoundLevel }>) {
  return (
    <ArtSvg viewBox="0 0 48 48" size={size} className={className} strokeWidth={3.5} data={{ "data-level": level }}>
      <g stroke="currentColor">
        <path d="M5 18 h8 l11-9 v30 l-11-9 h-8z" />
        {level === "calm" ? <path d="M31 19 a8 8 0 0 1 0 10" /> : null}
        {level === "full" ? <path d="M31 17 a10 10 0 0 1 0 14 M37 11 a17 17 0 0 1 0 26" /> : null}
        {level === "off" ? <path d="M32 18 L44 30 M44 18 L32 30" strokeWidth={4.5} /> : null}
      </g>
    </ArtSvg>
  );
}

/** A bin, for "Remove this station". */
export function Trash({ size = 40, className }: ArtProps) {
  return (
    <ArtSvg viewBox="0 0 48 48" size={size} className={className} strokeWidth={3.5}>
      <g stroke="currentColor">
        <path d="M8 12 H40 M18 12 V7 H30 V12" />
        <path d="M11 12 L13 42 H35 L37 12" />
        <path d="M19 20 V34 M29 20 V34" />
      </g>
    </ArtSvg>
  );
}
