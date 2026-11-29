// `/rehearsal` (replay-graveyard 11, optional): a practice call against a ghost caller built from a train
// script. It opens no session, calls no model and sends no taar. Its only request is the cached list of
// buried scripts, used to pick the family people meet most; offline it uses the default ghost.
import type { FamilyGuess } from "@keen/engine";
import { useEffect, useMemo, useState } from "react";
import { useAnnounceMessages } from "../a11y/Announcer.tsx";
import { Plate, Stamp } from "../art/index.ts";
import { GhostCallerHero } from "../art/replay-ghost.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { fetchGraveyard } from "../graveyard/client.ts";
import { GHOSTS, chooseGhost, type GhostFile } from "./ghosts.ts";
import { Call } from "./RehearsalCall.tsx";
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
function Hero() {
  const { t } = useI18n();
  return (
    <header className="flex flex-col gap-3">
      <Plate className="relative flex flex-col items-center gap-3 !px-6 py-5">
        <GhostCallerHero className="w-full max-w-xs" />
        <h1 className="text-center font-heading text-[40px] font-bold leading-tight">{t("rehearsal.title")}</h1>
        <Stamp text={t("rehearsal.label")} tone="danger" className="text-xl" />
      </Plate>
      <p className="text-xl">{t("rehearsal.line")}</p>
      <details className="plate !p-0">
        <summary className="cursor-pointer px-4 py-3 text-xl font-bold" style={{ minHeight: 56 }}>{t("rehearsal.more")}</summary>
        <p className="px-4 pb-4 text-lg">{t("rehearsal.intro")}</p>
      </details>
    </header>
  );
}
export default function RehearsalPage({ fetchFn = liveFetch, file = GHOSTS }: Props) {
  const { t, lang } = useI18n();
  const buried = useBuriedFamilies(fetchFn);
  useAnnounceMessages([buried === null ? { id: "rehearsal:loading", say: (tr) => tr("rehearsal.loading") } : null]);
  const choice = useMemo(() => (buried === null ? null : chooseGhost({ lang, buried, file })), [buried, lang, file]);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 p-4 pb-10">
      <Hero />
      {buried === null ? <p className="text-xl">{t("rehearsal.loading")}</p> : null}
      {buried !== null && choice === null ? <p className="text-xl">{t("rehearsal.unavailable")}</p> : null}
      {choice === null ? null : <Call key={choice.ghost.id} choice={choice} ghost={choice.ghost} />}
    </main>
  );
}
