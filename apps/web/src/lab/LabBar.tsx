// One horizontal bar in inline SVG: an ink-rimmed track and a flat fill of `pct` percent. It is decorative
// (aria-hidden): the figure is always printed beside it, so the bar never carries a fact by itself.
import { toneColour, type Tone } from "../art/index.ts";

export type LabBarProps = Readonly<{ pct: number | null; tone: Tone }>;

export function LabBar({ pct, tone }: LabBarProps) {
  const width = pct === null || !Number.isFinite(pct) ? 0 : Math.min(100, Math.max(0, pct));
  return (
    <svg aria-hidden="true" focusable="false" width="100%" height="26" className="block" data-pct={pct === null ? "none" : String(width)}>
      <rect x="1.5" y="1.5" height="23" rx="6" style={{ width: "calc(100% - 3px)" }} fill="var(--color-cream)" stroke="var(--color-ink)" strokeWidth="3" strokeDasharray={pct === null ? "6 5" : undefined} />
      {width > 0 ? <rect x="1.5" y="1.5" height="23" rx="6" style={{ width: `calc((100% - 3px) * ${width / 100})` }} fill={toneColour(tone)} stroke="var(--color-ink)" strokeWidth="3" /> : null}
    </svg>
  );
}
