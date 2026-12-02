// The only station state that survives a reload (live-station design, decision 3): the displayed
// stage, which one-shot lines were used, and the keen flags. Numbers, booleans and an id: no
// transcript, no engine state (that holds evidence, which is transcript text).
import { StageSchema } from "@keen/engine";
import { z } from "zod";
import { KeenFlagsSchema } from "../../keen/keen-flags.ts";
export const SESSION_SNAPSHOT_KEY = "keen.station.session";
export const PersistSnapshotSchema = z
  .object({
    sessionId: z.string().max(64).nullable(),
    displayedStage: StageSchema,
    cutIn: z.enum(["idle", "waiting", "spoken", "shown", "text"]),
    keen: KeenFlagsSchema,
  })
  .strict();
export type PersistSnapshot = z.infer<typeof PersistSnapshotSchema>;
export function saveSnapshot(storage: Storage, snapshot: PersistSnapshot): void {
  try {
    storage.setItem(SESSION_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Storage refused: the call goes on, a reload would start from nothing.
  }
}
export function loadSnapshot(storage: Storage): PersistSnapshot | null {
  try {
    const raw = storage.getItem(SESSION_SNAPSHOT_KEY);
    if (raw === null) return null;
    const parsed = PersistSnapshotSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
    storage.removeItem(SESSION_SNAPSHOT_KEY);
  } catch {
    clearSnapshot(storage);
  }
  return null;
}
export function clearSnapshot(storage: Storage): void {
  try {
    storage.removeItem(SESSION_SNAPSHOT_KEY);
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}
