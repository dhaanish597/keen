// Lane R art: one pictogram and one colour band per script family, for the Replay ticket picker. Same grid
// and stroke as Pictos.tsx (48 units, currentColor). Always shown beside the family's words, never alone.
import type { DemoScript } from "@keen/engine";
import type { ReactNode } from "react";
import { BankCard, Family, Gear, PhoneHandset, Ticket } from "./Pictos.tsx";
import { ArtSvg, type ArtProps } from "./svg.tsx";
import type { Tone } from "./tone.ts";

export type ScriptFamily = DemoScript["family"];

function drawn(drawing: ReactNode): (props: ArtProps) => ReactNode {
  return function Drawn({ size = 32, title, className }: ArtProps) {
    return (
      <ArtSvg viewBox="0 0 48 48" size={size} title={title} className={className} strokeWidth={3.5}>
        <g stroke="currentColor">{drawing}</g>
      </ArtSvg>
    );
  };
}

/** A parcel with a tape stripe and a label. */
export const Parcel = drawn(<><path d="M6 15 L24 7 L42 15 V35 L24 43 L6 35 Z" /><path d="M6 15 L24 23 L42 15 M24 23 V43" /><path d="M15 11 L33 19" /></>);
/** A lightning bolt, for the electricity call. */
export const Bolt = drawn(<path d="M27 4 L10 27 H22 L19 44 L38 20 H26 Z" fill="currentColor" />);
/** A rising line chart, for the investment group. */
export const Chart = drawn(<><path d="M6 6 V42 H44" /><path d="M12 34 L20 24 L28 29 L40 12" /><path d="M32 12 H40 V20" /></>);
/** A tick mark, for "Not a scam". */
export const Tick = drawn(<path d="M8 25 L19 36 L40 12" strokeWidth={7} />);
/** A gavel is Law; the legal word is on the ticket. */
export { Law } from "./Pictos.tsx";

const PICTO: Readonly<Record<ScriptFamily, (props: ArtProps) => ReactNode>> = {
  digital_arrest: PhoneHandset,
  courier_customs: Parcel,
  bank_kyc: BankCard,
  investment_group: Chart,
  electricity: Bolt,
  relative_emergency: Family,
  tech_support: Gear,
  job_task: Ticket,
  benign: PhoneHandset,
};

const BAND: Readonly<Record<ScriptFamily, Tone>> = {
  digital_arrest: "exchange",
  courier_customs: "amber",
  bank_kyc: "teal",
  investment_group: "rust",
  electricity: "amber",
  relative_emergency: "rust",
  tech_support: "teal",
  job_task: "exchange",
  benign: "safe",
};

/** The family's colour band on a ticket. The words beside it name the family, so colour is never alone. */
export const familyBand = (family: ScriptFamily): Tone => BAND[family];

export type FamilyPictoProps = ArtProps & Readonly<{ family: ScriptFamily }>;

export function FamilyPicto({ family, size = 48, title, className }: FamilyPictoProps) {
  const Picto = PICTO[family];
  return <>{Picto({ size, ...(title !== undefined ? { title } : {}), ...(className !== undefined ? { className } : {}) })}</>;
}
