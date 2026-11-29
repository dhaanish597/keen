import type { ReactNode } from "react";
/** A big white plate with a pictogram and a short label: one choice of a step. */
export function ChoicePlate({ icon, label, onClick }: Readonly<{ icon: ReactNode; label: string; onClick: () => void }>) {
  return (
    <button type="button" onClick={onClick} className="plate plate-button justify-start" style={{ minHeight: 88 }}>
      <span aria-hidden="true" className="flex-none">{icon}</span>
      <span className="text-left text-[26px]">{label}</span>
    </button>
  );
}
