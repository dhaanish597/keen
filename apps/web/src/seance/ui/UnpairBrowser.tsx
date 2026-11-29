// "Unpair this browser" (redaction-privacy: delete controls). It asks once, deletes this guardian on
// the server, then forgets the key held in this browser. Nothing is forgotten if the server could
// not be reached, so the family member can try again.
import { useState } from "react";
import { useAnnounceMessages } from "../../a11y/Announcer.tsx";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { clearGuardian, type StoredGuardian } from "../../switchboard/guardian-store.ts";
import { unpairBrowser } from "../unpair-client.ts";
const TARGET = { minHeight: 56 } as const;
const PRIMARY = { minHeight: 64 } as const;
type Phase = "idle" | "asking" | "working" | "failed";
export type UnpairBrowserProps = Readonly<{
  guardian: StoredGuardian;
  /** Runs once the key is gone from this browser. The caller says "unpaired" and updates its list. */
  onDone: (guardian: StoredGuardian) => void;
  fetchFn?: typeof fetch;
  storage?: Storage;
}>;
const liveFetch: typeof fetch = (...args) => fetch(...args);
export function UnpairBrowser({ guardian, onDone, fetchFn = liveFetch, storage }: UnpairBrowserProps) {
  const { t } = useI18n();
  const [phase, setPhase] = useState<Phase>("idle");
  useAnnounceMessages([phase === "failed" ? { id: "unpair:failed", say: (tr) => tr("seance.unpair.failed") } : null]);
  const confirm = async (): Promise<void> => {
    setPhase("working");
    const outcome = await unpairBrowser(fetchFn, guardian.guardianKey);
    if (outcome === "failed") return setPhase("failed");
    clearGuardian(storage ?? window.localStorage, guardian.stationId);
    onDone(guardian);
  };
  if (phase === "asking" || phase === "working") {
    return (
      <div className="flex flex-col gap-3">
        <p>{t("seance.unpair.confirm", { nickname: guardian.nickname })}</p>
        <button type="button" disabled={phase === "working"} onClick={() => void confirm()} className="btn-plate w-full" style={PRIMARY}>
          {t("seance.unpair.yes")}
        </button>
        <button type="button" onClick={() => setPhase("idle")} className="plate w-full font-bold" style={TARGET}>
          {t("seance.unpair.no")}
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {phase === "failed" ? <p className="font-bold">{t("seance.unpair.failed")}</p> : null}
      <button type="button" onClick={() => setPhase("asking")} className="plate w-full font-bold" style={TARGET}>
        {t("seance.unpair.action")}
      </button>
    </div>
  );
}
