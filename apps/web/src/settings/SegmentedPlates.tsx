// A real radio group drawn as a row of plates (Calm / Full / Off, English / Hindi / Tamil). The inputs are
// ordinary radios, visually hidden but focusable; the plate next to each one shows the choice. The chosen
// plate is filled and carries a tick, so the state is never colour alone.
import type { ReactNode } from "react";

export type SegmentOption<V extends string> = Readonly<{ value: V; label: string; lang?: string; icon?: ReactNode }>;
export type SegmentedPlatesProps<V extends string> = Readonly<{
  name: string;
  labelledBy: string;
  describedBy?: string;
  value: V;
  options: readonly SegmentOption<V>[];
  onChange: (value: V) => void;
  disabled?: boolean;
  /** "row": always side by side (short labels). "stack": one per line on a phone, side by side from 640 px. */
  layout?: "row" | "stack";
}>;

const PLATE =
  "relative flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border-[3px] border-ink bg-plate px-1 py-2 text-center font-bold text-ink " +
  "shadow-[0_4px_0_var(--color-ink)] transition-colors duration-200 " +
  "peer-checked:bg-exchange peer-checked:text-plate peer-focus-visible:outline-[3px] peer-focus-visible:outline-exchange " +
  "peer-focus-visible:shadow-[0_0_0_5px_var(--color-signal),0_4px_0_var(--color-ink)] peer-disabled:opacity-60";

function Tick() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="absolute right-1 top-1 hidden group-has-[:checked]:block">
      <path d="M4 12 L10 18 L20 6" />
    </svg>
  );
}

export function SegmentedPlates<V extends string>({ name, labelledBy, describedBy, value, options, onChange, disabled = false, layout = "row" }: SegmentedPlatesProps<V>) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} {...(describedBy ? { "aria-describedby": describedBy } : {})} className={`grid gap-3 ${layout === "row" ? "grid-cols-3 gap-2" : "grid-cols-1 sm:grid-cols-3"}`}>
      {options.map((option) => (
        <label key={option.value} className="group block cursor-pointer" style={{ minHeight: 56 }}>
          <input
            type="radio" name={name} value={option.value} checked={value === option.value} disabled={disabled}
            onChange={() => onChange(option.value)} className="peer sr-only"
          />
          <span className={PLATE}>
            <Tick />
            {option.icon ?? null}
            <span {...(option.lang ? { lang: option.lang } : {})}>{option.label}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
