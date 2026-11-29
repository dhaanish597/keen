import { useEffect, useRef, useState } from "react";
import { useAnnounceMessages } from "../../a11y/Announcer.tsx";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { TFunction } from "../../i18n/t.ts";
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
const defaultOpen = (url: string): void => { window.open(url, "_blank", "noopener,noreferrer"); };
const defaultClear = (): void => { history.replaceState(null, "", window.location.pathname + window.location.search); };
/** `/pair#c=<code>`: nothing is sent until the family member chooses (R5.1). */
export function PairPage(props: PairPageProps) {
  const { t, lang } = useI18n();
  const hash = props.hash ?? window.location.hash;
  const code = codeFromHash(hash);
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
    <main className="mx-auto flex max-w-xl flex-col gap-6 p-6">
      <h1 ref={heading} tabIndex={-1} className="font-heading text-[32px] font-semibold outline-none">{t("pair.title")}</h1>
      <p>{t("pair.intro")}</p>
      {showActions ? (
        <>
          <button type="button" className="station-button" style={{ minHeight: 56 }} disabled={phase.kind === "working"}
            onClick={() => (props.openExternal ?? defaultOpen)(`${TELEGRAM}${code}`)}>{t("pair.telegram")}</button>
          <p className="opacity-80">{t("pair.telegram_hint")}</p>
          <button type="button" className="station-secondary" style={{ minHeight: 56 }} disabled={phase.kind === "working"}
            onClick={() => void pairBrowser()}>{t("pair.browser")}</button>
          <p className="opacity-80">{t("pair.browser_hint")}</p>
        </>
      ) : null}
      <p className="text-[22px]">{message}</p>
    </main>
  );
}
