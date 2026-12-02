import { useEffect, useRef, useState } from "react";
import { useAnnounceMessages } from "../../a11y/Announcer.tsx";
import { GuardianPairArt } from "../../art/guardian-pair.tsx";
import { Family, Globe, Telegram } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { TFunction } from "../../i18n/t.ts";
import "../../seance/seance.css";
import { saveGuardian } from "../guardian-store.ts";
import { codeFromHash, pairThisBrowser } from "./pair-client.ts";
export type PairPageProps = Readonly<{
  hash?: string;
  fetchFn?: typeof fetch;
  storage?: Storage;
  openExternal?: (url: string) => void;
  clearFragment?: () => void;
}>;
type Phase = Readonly<{ kind: "idle" } | { kind: "working" } | { kind: "done"; nickname: string } | { kind: "error"; key: string }>;
const TELEGRAM = "https://t.me/KeenOperatorBot?start=";
const ERROR_KEYS = { expired: "pair.error.expired", used_or_full: "pair.error.used_or_full", rate: "pair.error.rate", network: "pair.error.network" } as const;
const STEPS = [
  { key: "pair.step.open", Picto: Globe },
  { key: "pair.step.choose", Picto: Family },
  { key: "pair.step.taar", Picto: Telegram },
] as const;
const defaultOpen = (url: string): void => { window.open(url, "_blank", "noopener,noreferrer"); };
const defaultClear = (): void => { history.replaceState(null, "", window.location.pathname + window.location.search); };
/** Three numbered steps, each a pictogram plate. The page has one heading; the steps are a list. */
function Steps() {
  const { t } = useI18n();
  return (
    <ol className="flex flex-col gap-3">
      {STEPS.map(({ key, Picto }, i) => (
        <li key={key} className="plate flex items-center gap-4">
          <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-[3px] border-ink bg-signal font-mono text-[1.2em] font-bold">{i + 1}</span>
          <Picto size={44} className="shrink-0 text-exchange" />
          <span className="font-bold">{t(key)}</span>
        </li>
      ))}
    </ol>
  );
}
function Actions(props: Readonly<{ busy: boolean; onTelegram: () => void; onBrowser: () => void }>) {
  const { t } = useI18n();
  return (
    <>
      <div className="flex flex-col gap-2">
        <button type="button" className="btn-plate w-full" style={{ minHeight: 64 }} disabled={props.busy} onClick={props.onTelegram}>
          <Telegram size={36} className="shrink-0" />{t("pair.telegram")}
        </button>
        <p className="seance-small px-1 text-muted">{t("pair.telegram_hint")}</p>
      </div>
      <div className="flex flex-col gap-2">
        <button type="button" className="plate w-full font-bold" style={{ minHeight: 64 }} disabled={props.busy} onClick={props.onBrowser}>{t("pair.browser")}</button>
        <p className="seance-small px-1 text-muted">{t("pair.browser_hint")}</p>
      </div>
    </>
  );
}
/** `/pair#c=<code>`: nothing is sent until the family member chooses (R5.1). */
export function PairPage(props: PairPageProps) {
  const { t, lang } = useI18n();
  // Read once: pairing clears the fragment from the address bar, and the page must not then claim there was no code.
  const [code] = useState(() => codeFromHash(props.hash ?? window.location.hash));
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  async function pairBrowser(): Promise<void> {
    if (code === null) return;
    setPhase({ kind: "working" });
    const result = await pairThisBrowser(props.fetchFn ?? fetch, code, lang);
    if (!result.ok) return setPhase({ kind: "error", key: ERROR_KEYS[result.reason] });
    saveGuardian(props.storage ?? localStorage, result.guardian);
    (props.clearFragment ?? defaultClear)();
    setPhase({ kind: "done", nickname: result.guardian.nickname });
  }
  const say = (tr: TFunction): string => (code === null ? tr("pair.error.no_code") : phase.kind === "error" ? tr(phase.key)
    : phase.kind === "done" ? tr("pair.done", { nickname: phase.nickname }) : phase.kind === "working" ? tr("pair.working") : "");
  const message = say(t);
  useAnnounceMessages([message === "" ? null : { id: `pair:${code === null ? "no_code" : phase.kind}:${phase.kind === "error" ? phase.key : ""}`, say }]);
  const showActions = code !== null && phase.kind !== "done";
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-5 p-4">
      <section className="plate flex flex-col gap-4">
        <h1 ref={heading} tabIndex={-1} style={{ outline: "none", boxShadow: "none" }}>{t("pair.title")}</h1>
        <GuardianPairArt />
        <p>{t("pair.intro")}</p>
      </section>
      {showActions ? (
        <>
          <Steps />
          <Actions busy={phase.kind === "working"} onTelegram={() => (props.openExternal ?? defaultOpen)(`${TELEGRAM}${code}`)} onBrowser={() => void pairBrowser()} />
        </>
      ) : null}
      {message === "" ? null : <p className="plate font-bold">{message}</p>}
      {phase.kind === "done" ? <a href="/seance" className="btn-plate w-full" style={{ minHeight: 64 }}>{t("pair.standby")}</a> : null}
    </main>
  );
}
