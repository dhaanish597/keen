// The practice call itself (replay-graveyard 11): the ghost's lines on telegram strips, three choices as
// pictogram plates, a calm feedback plate, and the toll ticket at the end. Scoring is in score.ts.
import { useState } from "react";
import { useAnnounceMessages } from "../a11y/Announcer.tsx";
import { PhoneHandset, Plate, TelegramForm, TollTicket, type Tone } from "../art/index.ts";
import { Tick } from "../art/replay-family.tsx";
import { Bubble, Shield } from "../art/replay-ghost.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { HelpFooter } from "../station/ui/HelpFooter.tsx";
import type { Ghost, GhostChoice } from "./ghosts.ts";
import weightsFile from "./rehearsal-weights.json" with { type: "json" };
import { feedbackBand, parseWeights, rehearsalScore, type FeedbackBand } from "./score.ts";
import { cardOrder, choose, start, type Choice, type Session } from "./session.ts";
const WEIGHTS = parseWeights(weightsFile);
const TARGET = { minHeight: 64 } as const;
const CHOICE = "plate flex w-full items-center gap-4 text-left text-2xl font-bold hover:bg-cream";
const ICON = { rite: Shield, risky: Bubble, hang_up: PhoneHandset } as const;
const BAND_TONE: Readonly<Record<FeedbackBand, Tone>> = { steady: "safe", learning: "amber", practice: "rust" };
const riteKey = (stage: number): string => (stage <= 4 ? `rite.${stage}` : "keen.card.rite.callback");
const RECENT = 2;
function Lines({ session, ghost }: Readonly<{ session: Session; ghost: Ghost }>) {
  const { t } = useI18n();
  const latest = session.shown.length - 1;
  const earlier = session.shown.slice(0, Math.max(0, session.shown.length - RECENT));
  const line = (text: string, turn: number, index: number) =>
    index === latest ? (
      <TelegramForm key={turn} header={t("rehearsal.caller")} tone="exchange" className="!normal-case !tracking-normal" style={{ fontFamily: "var(--font-body)" }}>
        <p className="text-2xl font-bold">{text}</p>
      </TelegramForm>
    ) : (
      <p key={turn} className="border-l-4 border-line pl-3 text-xl">{text}</p>
    );
  return (
    <div role="log" aria-live="polite" lang={ghost.lang} className="flex flex-col gap-3">
      {earlier.length === 0 ? null : (
        <details className="plate !p-0">
          <summary className="cursor-pointer px-4 py-3 text-lg font-bold" style={{ minHeight: 56 }}>{t("rehearsal.earlier")}</summary>
          <div className="flex flex-col gap-2 px-4 pb-4">{earlier.map((l) => <p key={l.turn} className="border-l-4 border-line pl-3 text-xl">{l.text}</p>)}</div>
        </details>
      )}
      {session.shown.map((l, index) => (index < earlier.length ? null : line(l.text, l.turn, index)))}
    </div>
  );
}
function Cards({ session, onChoose }: Readonly<{ session: Session; onChoose: (kind: Choice) => void }>) {
  const { t } = useI18n();
  const stage = session.stage ?? 1;
  const label: Record<Choice, string> = { rite: t(riteKey(stage)), risky: t(`rehearsal.risky.${stage}`), hang_up: t("rehearsal.hang_up") };
  return (
    <div role="group" aria-label={t("rehearsal.pick")} className="flex flex-col gap-4">
      <p className="text-2xl font-extrabold">{t("rehearsal.pick")}</p>
      {cardOrder(session.next).map((kind) => {
        const Icon = ICON[kind];
        return (
          <button key={kind} type="button" onClick={() => onChoose(kind)} className={CHOICE} style={TARGET}>
            <Icon size={48} className="shrink-0" />
            {label[kind]}
          </button>
        );
      })}
    </div>
  );
}
function Feedback({ last }: Readonly<{ last: Choice }>) {
  const { t } = useI18n();
  const safe = last !== "risky";
  return (
    <Plate tone={safe ? "safe" : "amber"} className="flex flex-col gap-1" data-testid="rehearsal-feedback" data-tone={safe ? "safe" : "amber"}>
      <p className="flex items-center gap-2 text-2xl font-extrabold">{safe ? <Tick size={32} /> : null}{t(safe ? "rehearsal.good" : "rehearsal.think")}</p>
      <p className="text-xl">{t(`rehearsal.feedback.${last}`)}</p>
    </Plate>
  );
}
function Result({ session, onAgain }: Readonly<{ session: Session; onAgain: () => void }>) {
  const { t } = useI18n();
  const score = rehearsalScore(session.behaviours, WEIGHTS.weights);
  const band = feedbackBand(score, WEIGHTS.bands);
  const safe = session.behaviours.filter((b) => b.kind !== "risky").length;
  return (
    <section className="flex flex-col gap-4">
      <TollTicket tone={BAND_TONE[band]} serial={`${safe}/${session.behaviours.length}`} holes={safe} className="flex flex-col gap-2">
        <h2 className="font-heading text-3xl font-bold">{t("rehearsal.result.title")}</h2>
        <p className="text-3xl font-extrabold">{t("rehearsal.result.score", { score })}</p>
        <p className="text-xl">{t(`rehearsal.band.${band}`)}</p>
      </TollTicket>
      <button type="button" onClick={onAgain} className="btn-plate" style={TARGET}>{t("rehearsal.again")}</button>
      <HelpFooter />
    </section>
  );
}
export function Call({ choice, ghost }: Readonly<{ choice: GhostChoice; ghost: Ghost }>) {
  const { t } = useI18n();
  const [session, setSession] = useState<Session | null>(null);
  const last = session?.last ?? null;
  useAnnounceMessages([last === null ? null : { id: `rehearsal:feedback:${last}`, say: (tr) => tr(`rehearsal.feedback.${last}`) }]);
  if (session === null) {
    return (
      <>
        {choice.fellBackToEnglish ? <p className="text-xl">{t("rehearsal.ghost_english")}</p> : null}
        <button type="button" onClick={() => setSession(start(ghost))} className="btn-plate" style={TARGET}>
          <PhoneHandset size={36} />{t("rehearsal.start")}
        </button>
      </>
    );
  }
  return (
    <>
      <Lines session={session} ghost={ghost} />
      {last === null ? null : <Feedback last={last} />}
      {session.phase === "deciding" ? <Cards session={session} onChoose={(kind) => setSession(choose(ghost, session, kind))} /> : <Result session={session} onAgain={() => setSession(start(ghost))} />}
    </>
  );
}
