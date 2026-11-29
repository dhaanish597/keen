// The Enamel Exchange art kit (ui-design.md, D104). Inline SVG, no raster art, no hex (colours are CSS
// variables from index.css). Every drawing is aria-hidden unless it is given a `title`; a drawing that
// carries state also needs a text label beside it. Motion classes live in theme/enamel.css and stop
// under prefers-reduced-motion and in calm mode. Components that hold text (Plate, TollTicket,
// TelegramForm, Stamp) are HTML on an enamel frame and are not hidden from assistive technology.
export { Board, lampsForStage, type BoardLamps, type BoardProps } from "./Board.tsx";
export { Cord, type CordProps } from "./Cord.tsx";
export { JackLamp, type JackLampProps, type LampState } from "./JackLamp.tsx";
export { KeenMark, KeenWordmark } from "./KeenMark.tsx";
export { Plate, type PlateProps, type PlateTone } from "./Plate.tsx";
export { BankCard, Family, Gear, GhostCaller, Globe, Language, Law, Microphone, NoRecording, PhoneHandset, RedactionBar, Speaker, Telegram, Ticket } from "./Pictos.tsx";
export { Stamp, type StampProps } from "./Stamp.tsx";
export { StagePictogram, type StagePictogramProps } from "./StagePictogram.tsx";
export { TelegramForm, type TelegramFormProps } from "./TelegramForm.tsx";
export { TollTicket, type TollTicketProps } from "./TollTicket.tsx";
export type { ArtProps } from "./svg.tsx";
export { stageTone, toneColour, type Tone } from "./tone.ts";
