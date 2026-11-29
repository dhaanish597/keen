// Which cut-in line the station speaks. It says "your family has been alerted" only when a guardian
// was really notified (R14.3, P31): a confirmed Telegram send or a séance ack.
export const NOTIFY_WAIT_MS = 3_000;
export type CutInLine = "cutin.alerted" | "cutin.listening";
export const chooseCutInLine = (notified: boolean): CutInLine => (notified ? "cutin.alerted" : "cutin.listening");
