import { useEffect, useRef } from "react";
import { alertLabelKey } from "@keen/engine/switchboard";
import { TelegramForm, stageTone } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { Taar } from "../core/seance-state.ts";
type Props = Readonly<{ taar: Taar | null; nickname: string | null; onRendered: (alertId: string) => void }>;
/**
 * The taar on the page (R6.3): an Indian telegram form. The header band is in the stage colour ("Taar, stage 3"),
 * and two ruled lines carry the station nickname and the plain stage label. Announced once, never dismisses
 * itself, and reports its render for the ack. It has no button: Hang up now is the page's one action.
 */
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
  const header = taar.stage === 0 ? t("seance.taar.header_risk") : t("seance.taar.header", { stage: taar.stage });
  return (
    <TelegramForm role="alert" tone={stageTone(taar.stage)} className="text-[22px] shadow-[0_4px_0_var(--color-ink)]" data-testid="taar-banner" data-stage={taar.stage} header={header}>
      <p data-slot="nickname">{nickname ?? ""}</p>
      <p data-slot="label">{label}</p>
    </TelegramForm>
  );
}
