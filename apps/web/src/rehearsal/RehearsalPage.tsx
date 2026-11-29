// `/rehearsal` (replay-graveyard 11, optional): a practice call against a ghost caller built from a train
// script. It opens no session, calls no model and sends no taar. Its only request is the cached list of
// buried scripts, used to pick the family people meet most; offline it uses the default ghost.
import type { FamilyGuess } from "@keen/engine";
import { useEffect, useMemo, useState } from "react";
import { useAnnounceMessages } from "../a11y/Announcer.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { fetchGraveyard } from "../graveyard/client.ts";
import { HelpFooter } from "../station/ui/HelpFooter.tsx";
import { GHOSTS, chooseGhost, type Ghost, type GhostChoice, type GhostFile } from "./ghosts.ts";
import weightsFile from "./rehearsal-weights.json" with { type: "json" };
import { cardOrder, choose, start, type Choice, type Session } from "./session.ts";
import { feedbackBand, parseWeights, rehearsalScore } from "./score.ts";

const WEIGHTS = parseWeights(weightsFile);
const TARGET = { minHeight: 56 } as const;
const BUTTON = "w-full border-4 border-bone px-4 py-2 text-left text-xl font-bold text-bone hover:bg-cabinet focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-focus-night";
const liveFetch: typeof fetch = (...args) => fetch(...args);
type Props = Readonly<{ fetchFn?: typeof fetch; file?: GhostFile }>;

/** The most-buried family needs the list once; any failure means "nothing known", which is fine. */
function useBuriedFamilies(fetchFn: typeof fetch): readonly FamilyGuess[] | null {
  const [buried, setBuried] = useState<readonly FamilyGuess[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    void fetchGraveyard(fetchFn, null).then((result) => {
      if (!cancelled) setBuried(result.ok ? result.page.tombstones.map((t) => t.family) : []);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchFn]);
  return buried;
}

function riteKey(stage: number): string {
  return stage <= 4 ? `rite.${stage}` : "keen.card.rite.callback";
}

function Cards({ session, onChoose }: Readonly<{ session: Session; onChoose: (kind: Choice) => void }>) {
  const { t } = useI18n();
  const stage = session.stage ?? 1;
  const label: Record<Choice, string> = { rite: t(riteKey(stage)), risky: t(`rehearsal.risky.${stage}`), hang_up: t("rehearsal.hang_up") };
  return (
    <div role="group" aria-label={t("rehearsal.pick")} className="flex flex-col gap-3">
      <p className="text-lg font-bold">{t("rehearsal.pick")}</p>
      {cardOrder(session.next).map((kind) => (
        <button key={kind} type="button" onClick={() => onChoose(kind)} className={BUTTON} style={TARGET}>
          {label[kind]}
        </button>
      ))}
    </div>
  );
}

function Result({ session, onAgain }: Readonly<{ session: Session; onAgain: () => void }>) {
  const { t } = useI18n();
  const score = rehearsalScore(session.behaviours, WEIGHTS.weights);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-heading text-2xl font-bold">{t("rehearsal.result.title")}</h2>
      <p className="text-xl font-bold">{t("rehearsal.result.score", { score })}</p>
      <p className="text-lg">{t(`rehearsal.band.${feedbackBand(score, WEIGHTS.bands)}`)}</p>
      <button type="button" onClick={onAgain} className={BUTTON} style={TARGET}>
        {t("rehearsal.again")}
      </button>
      <HelpFooter />
    </section>
  );
}

function Call({ choice, ghost }: Readonly<{ choice: GhostChoice; ghost: Ghost }>) {
  const { t } = useI18n();
  const [session, setSession] = useState<Session | null>(null);
  const last = session?.last ?? null;
  useAnnounceMessages([last === null ? null : { id: `rehearsal:feedback:${last}`, say: (tr) => tr(`rehearsal.feedback.${last}`) }]);
  if (session === null) {
    return (
      <>
        {choice.fellBackToEnglish ? <p className="text-lg text-cloak">{t("rehearsal.ghost_english")}</p> : null}
        <button type="button" onClick={() => setSession(start(ghost))} className={BUTTON} style={TARGET}>
          {t("rehearsal.start")}
        </button>
      </>
    );
  }
  return (
    <>
      <div role="log" aria-live="polite" lang={ghost.lang} className="flex flex-col gap-3 text-xl">
        {session.shown.map((line) => (
          <p key={line.turn}>
            <span className="mr-2 font-bold text-cloak">{t("rehearsal.caller")}:</span>
            {line.text}
          </p>
        ))}
      </div>
      {session.last === null ? null : <p className="border-l-4 border-brass pl-3 text-lg">{t(`rehearsal.feedback.${session.last}`)}</p>}
      {session.phase === "deciding" ? <Cards session={session} onChoose={(kind) => setSession(choose(ghost, session, kind))} /> : <Result session={session} onAgain={() => setSession(start(ghost))} />}
    </>
  );
}

export default function RehearsalPage({ fetchFn = liveFetch, file = GHOSTS }: Props) {
  const { t, lang } = useI18n();
  const buried = useBuriedFamilies(fetchFn);
  useAnnounceMessages([buried === null ? { id: "rehearsal:loading", say: (tr) => tr("rehearsal.loading") } : null]);
  const choice = useMemo(() => (buried === null ? null : chooseGhost({ lang, buried, file })), [buried, lang, file]);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-5 p-4 pb-10 text-bone">
      <header className="flex flex-col gap-2 pt-4">
        <h1 className="font-heading text-3xl font-bold leading-tight">{t("rehearsal.title")}</h1>
        <p className="w-fit border-2 border-brass px-3 py-1 text-lg font-bold text-brass">{t("rehearsal.label")}</p>
        <p className="text-lg text-cloak">{t("rehearsal.intro")}</p>
      </header>
      {buried === null ? <p className="text-lg text-cloak">{t("rehearsal.loading")}</p> : null}
      {buried !== null && choice === null ? <p className="text-lg">{t("rehearsal.unavailable")}</p> : null}
      {choice === null ? null : <Call key={choice.ghost.id} choice={choice} ghost={choice.ghost} />}
    </main>
  );
}
