// `/graveyard` (replay-graveyard 10.2, 10.3): the scripts Keen has caught, as tombstone cards. Public:
// no login, no consent screen, no microphone. The only request is the cached list.
import { useAnnounceMessages } from "../../a11y/Announcer.tsx";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { useGraveyard } from "../useGraveyard.ts";
import { Tombstone } from "./Tombstone.tsx";

const TARGET = { minHeight: 56 } as const;
const BUTTON = "border-4 border-bone px-5 text-xl font-bold text-bone hover:bg-cabinet focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-focus-night";

function Notice({ onRetry }: Readonly<{ onRetry: () => void }>) {
  const { t } = useI18n();
  return (
    <div role="alert" className="flex flex-col items-start gap-3 border-l-4 border-keen pl-4 text-lg">
      <p>{t("graveyard.page.error")}</p>
      <button type="button" onClick={onRetry} className={BUTTON} style={TARGET}>
        {t("graveyard.page.retry")}
      </button>
    </div>
  );
}

type PageProps = Readonly<{ fetchFn?: typeof fetch }>;
const liveFetch: typeof fetch = (...args) => fetch(...args);

export default function GraveyardPage({ fetchFn = liveFetch }: PageProps) {
  const { t } = useI18n();
  const { state, loadMore, retry } = useGraveyard(fetchFn);
  const { status, tombstones, nextCursor, loadingMore, moreFailed } = state;
  useAnnounceMessages([
    status === "loading" ? { id: "graveyard:loading", say: (tr) => tr("graveyard.page.loading") } : null,
    status === "ready" && tombstones.length === 0 ? { id: "graveyard:empty", say: (tr) => tr("graveyard.page.empty") } : null,
  ]);
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-6 p-4 pb-10 text-bone">
      <header className="flex flex-col gap-2 pt-4">
        <h1 className="font-heading text-3xl font-bold leading-tight">{t("graveyard.page.title")}</h1>
        <p className="text-lg text-cloak">{t("graveyard.page.intro")}</p>
      </header>
      {status === "loading" ? <p className="text-lg text-cloak">{t("graveyard.page.loading")}</p> : null}
      {status === "error" ? <Notice onRetry={retry} /> : null}
      {status === "ready" && tombstones.length === 0 ? <p className="text-lg">{t("graveyard.page.empty")}</p> : null}
      {tombstones.length > 0 ? (
        <ul className="flex flex-col gap-6">
          {tombstones.map((tombstone) => (
            <li key={tombstone.id}>
              <Tombstone tombstone={tombstone} />
            </li>
          ))}
        </ul>
      ) : null}
      {status === "ready" && moreFailed ? <Notice onRetry={retry} /> : null}
      {status === "ready" && nextCursor !== null ? (
        <button type="button" onClick={loadMore} disabled={loadingMore} className={`${BUTTON} disabled:opacity-60`} style={TARGET}>
          {t("graveyard.page.more")}
        </button>
      ) : null}
    </main>
  );
}
