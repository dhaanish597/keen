// The two numbers that matter, as big tiles: how many answers Keen gave, and how many had less help
// (the word list alone). Each has a pictogram, a short label and the figure in large type.
import { Plate } from "../art/index.ts";
import { AnswersPicto, LessHelpPicto } from "../art/yard-lab.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import type { LabViewModel } from "./lab-view.ts";

export type LabTilesProps = Readonly<{ view: LabViewModel; anyDegraded: boolean }>;

const FIGURE = "font-mono text-[36px] font-bold leading-none sm:text-[56px]";

export function LabTiles({ view, anyDegraded }: LabTilesProps) {
  const { t } = useI18n();
  return (
    <ul className="grid grid-cols-2 gap-4" data-testid="lab-tiles">
      <li>
        <Plate tone="exchange" className="flex h-full flex-col items-start gap-1 px-4! py-4">
          <AnswersPicto size={44} className="shrink-0 rounded-full bg-plate" />
          <span className="font-bold">{t("lab.total")}</span>
          <span className={FIGURE}>{view.total}</span>
        </Plate>
      </li>
      <li>
        <Plate tone={anyDegraded ? "signal" : "plate"} className="flex h-full flex-col items-start gap-1 px-4! py-4" data-degraded={anyDegraded}>
          <LessHelpPicto size={44} className="shrink-0" />
          <span className="font-bold">{t("lab.tile.degraded")}</span>
          <span className={FIGURE}>{view.degradedShare}</span>
          <span className="sr-only">{t("lab.degraded")}</span>
        </Plate>
      </li>
    </ul>
  );
}
