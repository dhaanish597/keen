import { useEffect, useRef } from "react";
import { alertLabelKey } from "@keen/engine/switchboard";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { Taar } from "../core/seance-state.ts";
type Props = Readonly<{ taar: Taar | null; nickname: string | null; onRendered: (alertId: string) => void }>;
/** The taar on the page (R6.3). Announced once, never dismisses itself, and reports its render for the ack. */
export function TaarBanner({ taar, nickname, onRendered }: Props) {
  const { t } = useI18n();
  const reported = useRef<string | null>(null);
  const alertId = taar?.alertId ?? null;
  useEffect(() => {
    if (alertId === null || reported.current === alertId) return;
    reported.current = alertId;
    onRendered(alertId);
  }, [alertId, onRendered]);
  if (taar === null) return null;
  // One label rule for every channel (L1). A risk-only taar (stage 0) has no stage number to show.
  const label = t(alertLabelKey(taar.stage));
  const text = taar.stage === 0
    ? t("seance.taar.risk", { nickname: nickname ?? "", label })
    : t("seance.taar.text", { nickname: nickname ?? "", stage: taar.stage, label });
  return (
    <p role="alert" className="border-4 border-current p-4 text-xl font-semibold" data-testid="taar-banner">{text}</p>
  );
}
