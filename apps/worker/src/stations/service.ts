// The one place routes combine D1 and rooms (design): pair, unpair, and the live room name.
import type { Lang } from "@keen/engine";
import { log } from "../log.ts";
import { newGuardianId } from "../signing/ids.ts";
import { t } from "../telegram/strings.ts";
import type { Deps } from "./deps.ts";
import type { GuardianRow, NewGuardian, RedeemResult, StationRow } from "./repo.ts";
import { MAX_GUARDIANS } from "../room/state.ts";
export const liveRoom = (stationId: string): string => `st:${stationId}`;
export const demoRoom = (sessionId: string): string => `demo:${sessionId}`;
export type PairOutcome = Readonly<{ result: RedeemResult; guardian: GuardianRow | null }>;
function seedOf(row: GuardianRow): { gid: string; kind: "telegram" | "seance"; chatId: number | null; lang: Lang } {
  return { gid: row.id, kind: row.channel, chatId: row.chatId, lang: row.lang };
}
/** Adds a guardian through a pairing code, then tells a live room about it (mid-call pairing, R10.5). */
export async function pairGuardian(
  deps: Deps, station: StationRow, nonce: string, input: Omit<NewGuardian, "id">,
): Promise<PairOutcome> {
  const guardian: NewGuardian = { id: newGuardianId(), ...input };
  const now = deps.now();
  const result = await deps.repo.redeem({ nonce, stationId: station.id, now, guardian, maxGuardians: MAX_GUARDIANS });
  if (result !== "paired") return { result, guardian: null };
  const row: GuardianRow = { ...guardian, stationId: station.id, createdAt: now };
  await tell(() => deps.rooms.addGuardian(liveRoom(station.id), seedOf(row)), "add_guardian");
  return { result, guardian: row };
}
/** A room error never undoes the D1 change; it is logged without content. */
async function tell(run: () => Promise<unknown>, what: string): Promise<void> {
  try {
    await run();
  } catch {
    log({ event: "room_call_failed", kind: what });
  }
}
/** After the D1 row is gone: drop the guardian from a live room and tell a Telegram chat (R6.3, R6.5). */
export async function afterUnpair(deps: Deps, station: StationRow, row: GuardianRow): Promise<void> {
  await tell(() => deps.rooms.removeGuardian(liveRoom(station.id), row.id), "remove_guardian");
  if (row.channel === "telegram" && row.chatId !== null) {
    await deps.telegram.sendMessage(row.chatId, t(row.lang, "taar.telegram.unpaired", { nickname: station.nickname }));
  }
}
/** A removed station must not leave its transcript in a live room until the 60-minute alarm (privacy L10). */
export async function endLiveRoom(deps: Deps, station: StationRow): Promise<void> {
  await tell(() => deps.rooms.end(liveRoom(station.id)), "end_room");
}
export async function unpairAll(deps: Deps, station: StationRow, rows: readonly GuardianRow[]): Promise<void> {
  await Promise.all(rows.map((row) => afterUnpair(deps, station, row)));
}
