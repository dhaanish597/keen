// Which cut-in line the station speaks. It says "your family has been alerted" only when a guardian
// was really notified (R14.3, P31): a confirmed Telegram send or a séance ack.
import type { SwitchboardClient } from "./client.ts";
export const NOTIFY_WAIT_MS = 3_000;
export type CutInLine = "cutin.alerted" | "cutin.listening";
export const chooseCutInLine = (notified: boolean): CutInLine => (notified ? "cutin.alerted" : "cutin.listening");
type Watcher = Pick<SwitchboardClient, "subscribe" | "getState">;
/** True when a guardian is notified now or within `ms`. With nobody reachable it does not wait. */
export function waitForNotified(client: Watcher, ms: number, anyReachable: boolean): Promise<boolean> {
  if (client.getState().notified) return Promise.resolve(true);
  if (!anyReachable) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timer = setTimeout(() => { stop(); resolve(false); }, ms);
    const stop = client.subscribe((event) => {
      if (event.type !== "notified") return;
      clearTimeout(timer);
      stop();
      resolve(true);
    });
  });
}
export async function resolveCutInLine(client: SwitchboardClient): Promise<CutInLine> {
  return chooseCutInLine(await waitForNotified(client, NOTIFY_WAIT_MS, client.anyReachable()));
}
