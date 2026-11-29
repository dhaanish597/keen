import type { ReactNode } from "react";
import { Plate } from "../art/index.ts";

export type SettingSectionProps = Readonly<{
  id: string;
  title: string;
  /** The section's pictogram (art kit picto), drawn in `currentColor`. */
  picto: ReactNode;
  children: ReactNode;
}>;

/** One group of settings: a white plate with its pictogram and a big heading. The section is a named region. */
export function SettingSection({ id, title, picto, children }: SettingSectionProps) {
  return (
    <section aria-labelledby={id}>
      <Plate className="flex flex-col gap-4 px-4! py-5">
        <div className="flex items-center gap-3">
          <span className="shrink-0 text-exchange">{picto}</span>
          <h2 id={id} className="min-w-0 font-heading font-bold">{title}</h2>
        </div>
        {children}
      </Plate>
    </section>
  );
}
