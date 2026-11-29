// The numbers a reloaded séance needs (seance-view R4.2, 7.3, 6.3): the highest stage seen, when the
// last hang-up request went out, and which alerts were acknowledged. No transcript text, ever (P37).
import { IdSchema, SessionIdSchema, StageSchema } from "@keen/engine";
import { z } from "zod";
export const SeancePersistSchema = z.object({
  sessionId: SessionIdSchema,
  displayedStage: StageSchema,
  hangupLastSentAt: z.int().nonnegative().nullable(),
  ackedAlertIds: z.array(IdSchema).max(10),
}).strict();
export type SeancePersist = z.infer<typeof SeancePersistSchema>;
export const persistKey = (sessionId: string): string => `keen.seance.state.${sessionId}`;
const demo = new Map<string, SeancePersist>();
const fallback = new Map<string, SeancePersist>();
export function resetDemoPersist(): void {
  demo.clear();
  fallback.clear();
}
export function savePersist(storage: Storage, snapshot: SeancePersist, isDemo: boolean): void {
  if (isDemo) {
    demo.set(snapshot.sessionId, snapshot);
    return;
  }
  try {
    storage.setItem(persistKey(snapshot.sessionId), JSON.stringify(snapshot));
    fallback.delete(snapshot.sessionId);
  } catch {
    fallback.set(snapshot.sessionId, snapshot);
  }
}
export function loadPersist(storage: Storage, sessionId: string): SeancePersist | null {
  const held = demo.get(sessionId) ?? fallback.get(sessionId);
  if (held !== undefined) return held;
  try {
    const raw = storage.getItem(persistKey(sessionId));
    if (raw === null) return null;
    const parsed = SeancePersistSchema.safeParse(JSON.parse(raw));
    if (parsed.success && parsed.data.sessionId === sessionId) return parsed.data;
    storage.removeItem(persistKey(sessionId));
  } catch {
    try { storage.removeItem(persistKey(sessionId)); } catch { /* storage is unusable: nothing to clear */ }
  }
  return null;
}
export function clearPersist(storage: Storage, sessionId: string): void {
  demo.delete(sessionId);
  fallback.delete(sessionId);
  try { storage.removeItem(persistKey(sessionId)); } catch { /* nothing to clear */ }
}
