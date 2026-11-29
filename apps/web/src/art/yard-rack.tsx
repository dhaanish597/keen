// The Graveyard's hero (lane Y): an Edmondson ticket rack. Each filled slot holds a card ticket standing
// up with its colour band; an empty slot is a dashed gap. `filled` is 0 for the empty state.
import { ArtSvg, type ArtProps } from "./svg.tsx";
import { CREAM, INK, LINE, PLATE, toneColour, type Tone } from "./tone.ts";

const SLOTS = 6;
const SLOT_W = 40;
const GAP = 6;
const LEFT = 14;
const TONES: readonly Tone[] = ["danger", "amber", "exchange", "rust", "teal", "safe"];

function Ticket({ index }: Readonly<{ index: number }>) {
  const x = LEFT + index * (SLOT_W + GAP) + 3;
  return (
    <g>
      <rect x={x} y={18} width={SLOT_W - 6} height={104} rx={4} fill={PLATE} strokeWidth={3.5} />
      <rect x={x} y={18} width={11} height={104} rx={4} fill={toneColour(TONES[index % TONES.length] ?? "exchange")} strokeWidth={3.5} />
      <circle cx={x + 24} cy={38} r={5} fill={CREAM} strokeWidth={3} />
      <path d={`M${x + 17} 62 h14 M${x + 17} 72 h10`} strokeWidth={3} />
    </g>
  );
}

function EmptySlot({ index }: Readonly<{ index: number }>) {
  const x = LEFT + index * (SLOT_W + GAP) + 3;
  return <rect x={x} y={78} width={SLOT_W - 6} height={40} rx={4} fill="none" stroke={LINE} strokeWidth={3.5} strokeDasharray="5 5" />;
}

export type TicketRackProps = ArtProps & Readonly<{ filled?: number }>;

export function TicketRack({ filled = 0, size = 300, title, className }: TicketRackProps) {
  const count = Number.isFinite(filled) ? Math.max(0, Math.min(SLOTS, Math.floor(filled))) : 0;
  return (
    <ArtSvg viewBox="0 0 300 170" width={size} height={typeof size === "number" ? (size * 170) / 300 : undefined} title={title} className={className} data={{ "data-filled": String(count) }}>
      {Array.from({ length: SLOTS }, (_, i) => (i < count ? <Ticket key={i} index={i} /> : <EmptySlot key={i} index={i} />))}
      <rect x="6" y="104" width="288" height="56" rx="10" fill={PLATE} strokeWidth={4} />
      <path d="M6 156 H294" stroke={INK} strokeWidth={8} />
      <rect x="104" y="116" width="92" height="30" rx="4" fill={CREAM} strokeWidth={3} />
      <path d="M116 131 h68" strokeWidth={3} strokeDasharray="2 7" />
      {[18, 282].map((cx) => <circle key={cx} cx={cx} cy={116} r={5} fill={LINE} strokeWidth={3} />)}
    </ArtSvg>
  );
}
