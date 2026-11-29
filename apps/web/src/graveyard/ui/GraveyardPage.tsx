// `/graveyard` (replay-graveyard 10.2, 10.3): the scripts Keen has caught, as card tickets in a rack. Public:
// no login, no consent screen, no microphone. The only request is the cached list.
import { Plate, RedactionBar } from "../../art/index.ts";
import { TicketRack } from "../../art/yard-rack.tsx";
import { useAnnounceMessages } from "../../a11y/Announcer.tsx";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { useGraveyard } from "../useGraveyard.ts";
import { Tombstone } from "./Tombstone.tsx";

const TARGET = { minHeight: 64 } as const;
const PRIMARY = "btn-plate";
const SECONDARY = "btn-plate bg-plate text-ink";

function Notice({ onRetry }: Readonly<{ onRetry: () => void }>) {
  const { t } = useI18n();
  return (
    <Plate role="alert" tone="plate" className="flex flex-col items-start gap-4 py-5">
      <p className="font-bold">{t("graveyard.page.error")}</p>
      <button type="button" onClick={onRetry} className={PRIMARY} style={TARGET}>
        {t("graveyard.page.retry")}
      </button>
    </Plate>
  );
}

function EmptyRack() {
  const { t } = useI18n();
  return (
    <Plate className="flex flex-col items-center gap-4 py-8 text-center">
      <TicketRack filled={0} size={300} className="max-w-full" />
      <p className="font-bold">{t("graveyard.page.empty")}</p>
    </Plate>
  );
}

function Header({ shown }: Readonly<{ shown: number }>) {
  const { t } = useI18n();
  return (
    <header className="flex flex-col gap-5 pt-4 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 flex-col gap-3">
        <h1>{t("graveyard.page.title")}</h1>
        <p>{t("graveyard.page.intro_short")}</p>
        <p className="flex items-center gap-3 font-bold">
          <RedactionBar size={40} className="shrink-0" />
          <span>{t("graveyard.page.note")}</span>
        </p>
      </div>
      {shown > 0 ? <TicketRack filled={shown} size={260} className="max-w-full shrink-0" /> : null}
    </header>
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
    <main className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-8 px-4 pb-12 text-ink">
      <Header shown={tombstones.length} />
      {status === "loading" ? <p>{t("graveyard.page.loading")}</p> : null}
      {status === "error" ? <Notice onRetry={retry} /> : null}
      {status === "ready" && tombstones.length === 0 ? <EmptyRack /> : null}
      {tombstones.length > 0 ? (
        <ul className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {tombstones.map((tombstone) => (
            <li key={tombstone.id}>
              <Tombstone tombstone={tombstone} />
            </li>
          ))}
        </ul>
      ) : null}
      {status === "ready" && moreFailed ? <Notice onRetry={retry} /> : null}
      {status === "ready" && nextCursor !== null ? (
        <button type="button" onClick={loadMore} disabled={loadingMore} className={`${SECONDARY} self-center`} style={TARGET}>
          {t("graveyard.page.more")}
        </button>
      ) : null}
    </main>
  );
}
