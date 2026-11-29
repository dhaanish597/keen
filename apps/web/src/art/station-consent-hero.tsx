// The consent hero: a phone on speaker, its sound reaching the Keen headset beside it. It says what
// Keen does in one picture: it listens beside the call. Decorative (aria-hidden), flat fills from tokens.
import { KeenMark } from "./KeenMark.tsx";
import { PhoneHandset } from "./Pictos.tsx";
import { ArtSvg, type ArtProps } from "./svg.tsx";
import { INK, LINE, PLATE, toneColour } from "./tone.ts";
export function ConsentHero({ className }: Pick<ArtProps, "className">) {
  return (
    <ArtSvg viewBox="0 0 360 150" width="100%" className={className} data={{ "data-hero": "consent" }}>
      <rect x="40" y="14" width="86" height="126" rx="14" fill={INK} />
      <rect x="40" y="8" width="86" height="126" rx="14" fill={PLATE} />
      <rect x="50" y="22" width="66" height="84" rx="6" fill={LINE} />
      <circle cx="83" cy="120" r="6" fill={LINE} />
      <g color={toneColour("exchange")} transform="translate(60 38)"><PhoneHandset size={46} /></g>
      <g strokeWidth={5} stroke={INK}>
        <path d="M146 54 a22 22 0 0 1 0 30" />
        <path d="M160 44 a38 38 0 0 1 0 50" />
        <path d="M174 34 a54 54 0 0 1 0 70" />
      </g>
      <rect x="216" y="20" width="108" height="108" rx="54" fill={INK} />
      <rect x="216" y="14" width="108" height="108" rx="54" fill={PLATE} />
      <g transform="translate(228 26)"><KeenMark size={84} /></g>
    </ArtSvg>
  );
}
