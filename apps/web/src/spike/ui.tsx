import type { ReactNode } from "react";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-night";
const BUTTON = `min-h-14 rounded-lg px-4 text-lg font-bold disabled:opacity-50 ${FOCUS}`;
export const PRIMARY_BUTTON = `${BUTTON} bg-lamp text-bakelite`;
export const SECONDARY_BUTTON = `${BUTTON} border border-brass bg-cabinet text-bone`;
export const FIELD = `min-h-14 w-full rounded-lg border border-brass bg-walnut px-3 text-lg text-bone ${FOCUS}`;

export function Panel(props: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-xl bg-walnut p-4">
      <h2 className="text-xl font-semibold text-brass">{props.title}</h2>
      {props.children}
    </section>
  );
}

export function Row(props: { label: string; value: string }) {
  return (
    <p className="text-base break-words">
      <span className="text-cloak">{props.label}: </span>
      {props.value}
    </p>
  );
}
