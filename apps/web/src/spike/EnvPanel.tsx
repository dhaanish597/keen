import type { WakeLockStatus } from "./useWakeLock.ts";
import { Panel, Row } from "./ui.tsx";

const yesNo = (value: boolean): string => (value ? "yes" : "no");

function wakeLockText(status: WakeLockStatus): string {
  if (status === "unsupported") return "not supported in this browser";
  if (status === "held") return "held (screen stays on)";
  return status === "idle" ? "not held" : status;
}

export interface EnvPanelProps {
  readonly recognitionSupported: boolean;
  readonly wakeLock: WakeLockStatus;
}

export function EnvPanel(props: EnvPanelProps) {
  return (
    <Panel title="This browser">
      <Row label="HTTPS (needed for the mic)" value={yesNo(window.isSecureContext)} />
      <Row label="Speech recognition" value={yesNo(props.recognitionSupported)} />
      <Row label="Speech synthesis" value={yesNo("speechSynthesis" in window)} />
      <Row label="Screen wake lock" value={wakeLockText(props.wakeLock)} />
    </Panel>
  );
}
