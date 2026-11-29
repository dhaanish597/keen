// Lane G: the guardian's board at rest. Every lamp is off and a cord hangs loose beside the jacks, its plug
// not seated: nobody is on the line yet. Built only from the art kit (Board, Cord); decorative, so aria-hidden.
import { Board, Cord } from "./index.ts";
export function GuardianStandbyArt({ className }: Readonly<{ className?: string }>) {
  return (
    <div aria-hidden="true" data-art="guardian-standby" className={`relative mx-auto flex w-full max-w-sm flex-col ${className ?? ""}`.trim()}>
      <Board className="w-full" />
      <Cord seated={false} size={72} className="-mt-8 ml-[18%]" />
    </div>
  );
}
