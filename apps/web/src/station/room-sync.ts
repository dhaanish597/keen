// What the station sends to its room, and how room events become station events. Only released
// (redacted) text and verdict facts leave: a verdict without evidence, an alert with a stage.
import type { EngineEvent, Verdict } from "@keen/engine";
import { toRoomVerdict, type AlertStage, type ClientMessage } from "@keen/engine/switchboard";
import type { ClientEvent } from "../switchboard/client.ts";
import type { StationEvent } from "./core/station-step.ts";
import type { Raw } from "./pipeline/holdback.ts";
const MAX_TEXT = 500;
export const utteranceMessage = (item: Raw): ClientMessage => ({
  type: "utterance", id: item.id, t: Math.max(0, item.t), text: item.text.slice(0, MAX_TEXT),
});
export const verdictMessage = (id: string, verdict: Verdict): ClientMessage => ({ type: "verdict", id, verdict: toRoomVerdict(verdict) });
const clampStage = (stage: number): AlertStage => (stage >= 5 ? 5 : stage <= 3 ? 3 : 4);
/** `taar` and `keen` engine events become alerts; `cut_in` stays on the station. */
export function alertFor(id: string, event: EngineEvent): ClientMessage | null {
  if (event.type === "cut_in") return null;
  return event.type === "keen"
    ? { type: "alert", id, event: "keen", stage: 5 }
    : { type: "alert", id, event: "taar", stage: clampStage(event.stage) };
}
/** Station events for one room event. `reachable` and `joined` come from the room's own facts. */
export function stationEventsFor(event: ClientEvent, telegram: number, anyReachable: boolean): readonly StationEvent[] {
  const reachable = Math.max(telegram, anyReachable ? 1 : 0);
  if (event.type === "notified") return [{ kind: "notified" }];
  if (event.type === "hangup_request") return [{ kind: "hangup_request", id: event.id }];
  if (event.type !== "message") return [];
  const message = event.message;
  if (message.type === "presence") {
    return [{ kind: "presence", reachable, joined: message.channel === "seance" && message.state === "joined" }];
  }
  if (message.type === "snapshot") return [{ kind: "presence", reachable, joined: false }];
  return [];
}
