// Lane G: the board on the pair screen. One cord is plugged into one jack and its lamp is lit: a family
// member joins the line. Built only from the art kit (Board); decorative, so aria-hidden.
import { Board, type BoardLamps } from "./index.ts";
const LAMPS: BoardLamps = ["off", "off", "lit", "off", "off"];
export function GuardianPairArt({ className }: Readonly<{ className?: string }>) {
  return (
    <div aria-hidden="true" data-art="guardian-pair" className={`mx-auto w-full max-w-xs ${className ?? ""}`.trim()}>
      <Board lamps={LAMPS} cords={[3]} className="w-full" />
    </div>
  );
}
