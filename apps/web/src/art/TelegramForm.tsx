// An Indian telegram form for taar banners: a header band with the word passed in (from i18n by the
// caller), ruled lines for the message and a perforated top and bottom edge (enamel.css).
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { toneColour, type Tone } from "./tone.ts";
export type TelegramFormProps = Omit<ComponentPropsWithoutRef<"div">, "title"> & Readonly<{ header: ReactNode; tone?: Tone }>;
export function TelegramForm({ header, tone = "ink", className, children, ...rest }: TelegramFormProps) {
  return (
    <div {...rest} className={`telegram${className ? ` ${className}` : ""}`} data-tone={tone}>
      <div
        className="-mx-4 -mt-2 mb-2 px-4 font-bold"
        style={{ background: toneColour(tone), color: "var(--color-plate)" }}
        data-slot="header"
      >
        {header}
      </div>
      {children}
    </div>
  );
}
