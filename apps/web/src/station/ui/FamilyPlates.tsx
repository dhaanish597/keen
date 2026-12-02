import { Cord, Family, Speaker, Ticket } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { StationView } from "../runtime.ts";
const ROW = { padding: "0.75rem 1rem" } as const;
/**
 * "Keen spoke on the call": shown once the cut-in was really spoken, with the line that was said. A line that
 * resolved to text (no voice for its language) says "Keen's line is shown on screen" instead.
 */
function CutInPlate({ view }: Readonly<{ view: StationView }>) {
  const { t } = useI18n();
  const { cutIn } = view.station;
  if (cutIn.status !== "spoken" && cutIn.status !== "shown" && cutIn.status !== "text") return null;
  return (
    <div data-testid="cutin-plate" className="plate flex items-center gap-4" style={ROW}>
      <span className="flex-none text-exchange">{cutIn.status === "text" ? <Ticket size={44} /> : <Speaker size={44} />}</span>
      <div className="flex flex-col">
        <p className="fs-24 font-bold">{t(cutIn.status === "text" ? "station.cutin.shown" : "station.cutin.spoke")}</p>
        {cutIn.line ? <p className="station-transcript">{t(cutIn.line)}</p> : null}
      </div>
    </div>
  );
}
/** A cord seated in its jack: a guardian has joined. Only drawn when the room says so. */
function JoinedPlate() {
  const { t } = useI18n();
  return (
    <div data-testid="family-joined" className="plate plate-safe flex items-center gap-4" style={ROW}>
      <Cord seated tone="safe" size={56} className="flex-none rounded-md bg-plate" />
      <p className="fs-24 font-bold">{t("station.family.joined")}</p>
    </div>
  );
}
function AlertedPlate() {
  const { t } = useI18n();
  return (
    <div className="plate flex items-center gap-4" style={ROW}>
      <span className="flex-none text-safe"><Family size={44} /></span>
      <p className="fs-24 font-bold"><span>{t("station.family.alerted")}</span></p>
    </div>
  );
}
/**
 * What Keen said and which family news is true. Nothing is claimed that has not happened. From stage 4
 * (`quiet`) the "Keen spoke" history plate hides; the family news stays, because it is still true and useful.
 */
export function FamilyPlates({ view, quiet = false }: Readonly<{ view: StationView; quiet?: boolean }>) {
  const { station } = view;
  const { status, line } = station.cutIn;
  const spoken = status === "spoken" || status === "shown" || status === "text";
  const alerted = station.notified && (status === "shown" || status === "text" || line === "cutin.alerted");
  if (!(spoken && !quiet) && !alerted && !station.joined) return null;
  return (
    <section data-testid="family-note" className="flex flex-col gap-3">
      {quiet ? null : <CutInPlate view={view} />}
      {alerted ? <AlertedPlate /> : null}
      {station.joined ? <JoinedPlate /> : null}
    </section>
  );
}
