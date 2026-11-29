// "Family's board" (ui-design Escalation, Guardian and Replay views): what a family member would see.
// She gets quieter as he gets louder: lamps light per stage, jacks ring from stage 3, the board's edge gets
// a faint grain and then a scorched vignette. The layers come from the séance's own pure mapping and are
// absent in calm mode and under reduced motion. Presence (the guardian jack) is the real room state.
import type { Stage } from "@keen/engine";
import { Board, Cord, JackLamp, Plate, StagePictogram, lampsForStage, type PlateTone } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { useReducedMotion } from "../../hooks/useReducedMotion.ts";
import { atmosphereFor, type Layer } from "../../seance/core/atmosphere.ts";
import { useSettings } from "../../settings/SettingsProvider.tsx";
import "./replay.css";
export type FamilyBoardProps = Readonly<{ stage: Stage; notified: boolean; joined: boolean }>;
const GRAIN_FROM = 2;
const SCORCH_FROM = 3;
const layerStyle = (layer: Layer) => ({ opacity: layer.opacity, animationDuration: `${layer.loopS}s` });
function presenceKey(notified: boolean, joined: boolean): string {
  if (joined) return "replay.family.state.joined";
  return notified ? "replay.family.state.alerted" : "replay.family.state.none";
}
const PLATE_TONES: readonly PlateTone[] = ["plate", "exchange", "teal", "amber", "rust", "danger"];
const plateTone = (stage: Stage): PlateTone => PLATE_TONES[stage] ?? "plate";
function StageBanner({ stage }: Readonly<{ stage: Stage }>) {
  const { t } = useI18n();
  return (
    <Plate tone={plateTone(stage)} className="flex items-center gap-4 !py-3" data-testid="family-stage" data-stage={stage}>
      <StagePictogram stage={stage} size={56} className="shrink-0" />
      <div className="min-w-0">
        <p className="text-2xl font-extrabold leading-tight">{stage === 0 ? t("stage.0.plain") : t("station.meter.summary", { n: stage, label: t(`stage.${stage}.plain`) })}</p>
        {stage === 0 ? null : <p className="text-lg font-bold tracking-wider [font-variant:small-caps]" data-folklore>{t(`stage.${stage}.folklore`)}</p>}
      </div>
    </Plate>
  );
}
function Presence({ notified, joined }: Readonly<{ notified: boolean; joined: boolean }>) {
  const { t } = useI18n();
  const state = joined ? "lit" : notified ? "ringing" : "off";
  return (
    <Plate className="flex items-center gap-3 !py-3" data-testid="family-presence" data-state={state}>
      <JackLamp state={state} tone="safe" size={48} className="shrink-0" />
      <Cord seated={joined} tone="safe" size={40} className="shrink-0" />
      <p className="min-w-0 flex-1 text-xl font-bold leading-tight">{t(presenceKey(notified, joined))}</p>
    </Plate>
  );
}
/** The family's board: stage plate, the switchboard with its lamps, and the guardian jack. */
export function FamilyBoard({ stage, notified, joined }: FamilyBoardProps) {
  const { t } = useI18n();
  const { settings } = useSettings();
  const reduced = useReducedMotion();
  const air = atmosphereFor(stage, { calm: settings.calm, reducedMotion: reduced });
  const ringing = air.ringJacks !== null;
  // ui-design Escalation: grain from stage 2, the scorched edge from stage 3 (the mapping's own sizes and loops).
  const grain = stage >= GRAIN_FROM ? air.grain : null;
  const scorch = stage >= SCORCH_FROM ? air.vignette : null;
  return (
    <section aria-labelledby="replay-family-board" className={`relative flex flex-col gap-4 overflow-hidden rounded-xl${stage === 5 ? " border-[16px] border-mourning bg-paper p-3" : ""}`} data-testid="family-board">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
        {grain === null ? null : <div data-layer="grain" className="replay-grain absolute inset-0" style={layerStyle(grain)} />}
        {scorch === null ? null : <div data-layer="vignette" className="replay-scorch absolute inset-0" style={layerStyle(scorch)} />}
      </div>
      <h2 id="replay-family-board" className="relative z-10 text-3xl font-bold">{t("replay.view.family")}</h2>
      <div className="relative z-10 flex flex-col gap-4">
        <StageBanner stage={stage} />
        <Board lamps={lampsForStage(stage, ringing)} cords={joined && stage > 0 ? [stage] : []} className={`w-full overflow-visible ${joined && stage > 0 ? "mb-3" : "-mb-5"}`} />
        <Presence notified={notified} joined={joined} />
      </div>
    </section>
  );
}
