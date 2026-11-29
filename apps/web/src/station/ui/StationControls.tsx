import type { ReactNode } from "react";
import { Board, JackLamp, Microphone } from "../../art/index.ts";
import { Gear } from "../../art/index.ts";
import { PlayTicket, StopSquare } from "../../art/station-pictos.tsx";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { StationViewState } from "../station-controller.ts";
/** Idle: the board with every lamp off. It carries "nothing is wrong yet" and the job of the screen. */
export function StationHero() {
  const { t } = useI18n();
  return (
    <section data-testid="station-hero" className="flex flex-col gap-4">
      <Board className="mx-auto max-w-sm" />
      <p className="text-center">{t("station.idle")}</p>
    </section>
  );
}
/** "Keen is listening". At stage 0 the lamp breathes (0.5 Hz): the only thing that moves. Calm mode and reduced motion stop it. */
export function ListeningStatus({ breathing }: Readonly<{ breathing: boolean }>) {
  const { t } = useI18n();
  return (
    <div className="plate flex items-center gap-4" style={{ padding: "0.75rem 1rem" }}>
      <JackLamp size={breathing ? 64 : 40} state={breathing ? "ringing" : "lit"} tone="exchange" className="flex-none" />
      <p className="fs-24 font-bold leading-snug">{t("station.listening")}</p>
    </div>
  );
}
type ControlsProps = Readonly<{ listening: StationViewState; onStart: () => void; onStop: () => void; status: ReactNode }>;
/** One action: Start listening (huge) while idle, Stop listening while a call is followed. */
export function StationControls({ listening, onStart, onStop, status }: ControlsProps) {
  const { t } = useI18n();
  const live = listening.phase === "listening";
  return (
    <section className="flex flex-col gap-3">
      {live ? status : null}
      {live ? (
        <button type="button" onClick={onStop} className="plate plate-button">
          <StopSquare size={32} />
          {t("station.stop")}
        </button>
      ) : (
        <button type="button" onClick={onStart} className="btn-plate w-full" style={{ minHeight: 88, fontSize: "calc(28px * var(--station-scale, 1))" }}>
          <Microphone size={44} />
          {t("station.start")}
        </button>
      )}
    </section>
  );
}
const LINK = "plate plate-button justify-start text-left";
export function SettingsLink() {
  const { t } = useI18n();
  return (
    <a href="/settings" className={LINK}>
      <Gear size={32} />
      {t("station.settings.link")}
    </a>
  );
}
export function ReplayLink() {
  const { t } = useI18n();
  return (
    <a href="/replay" className={LINK}>
      <PlayTicket size={32} />
      {t("replay.link")}
    </a>
  );
}
