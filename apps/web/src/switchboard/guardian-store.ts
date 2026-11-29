// A séance guardian's key, kept per station under `keen.guardian.<stationId>` (R5.2). The value is
// parsed with zod on every read; a value that fails, or whose key does not match its own station
// and gid, is deleted and treated as missing.
import { LangSchema } from "@keen/engine";
import { z } from "zod";
export const GUARDIAN_PREFIX = "keen.guardian.";
export const guardianKeyName = (stationId: string): string => `${GUARDIAN_PREFIX}${stationId}`;
export const StoredGuardianSchema = z
  .object({
    stationId: z.string().regex(/^[A-Za-z0-9_-]{16}$/),
    gid: z.string().regex(/^[A-Za-z0-9_-]{12}$/),
    guardianKey: z.string().min(1).max(200),
    nickname: z.string().min(1).max(100),
    lang: LangSchema,
  })
  .strict()
  .refine((g) => g.guardianKey.startsWith(`v1.gk.${g.stationId}.${g.gid}.`), {
    message: "the key must belong to this station and guardian",
  });
export type StoredGuardian = z.infer<typeof StoredGuardianSchema>;
function read(storage: Storage, name: string): StoredGuardian | null {
  try {
    const raw = storage.getItem(name);
    if (raw === null) return null;
    const parsed = StoredGuardianSchema.safeParse(JSON.parse(raw));
    if (parsed.success && name === guardianKeyName(parsed.data.stationId)) return parsed.data;
    storage.removeItem(name);
  } catch {
    try { storage.removeItem(name); } catch { /* storage is unusable; nothing more to do */ }
  }
  return null;
}
export function saveGuardian(storage: Storage, guardian: StoredGuardian): void {
  try {
    storage.setItem(guardianKeyName(guardian.stationId), JSON.stringify(guardian));
  } catch {
    // Storage refused: this page still works until it is closed.
  }
}
export const loadGuardian = (storage: Storage, stationId: string): StoredGuardian | null =>
  read(storage, guardianKeyName(stationId));
export function listGuardians(storage: Storage): readonly StoredGuardian[] {
  const names: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const name = storage.key(i);
    if (name !== null && name.startsWith(GUARDIAN_PREFIX)) names.push(name);
  }
  return names.flatMap((name) => read(storage, name) ?? []);
}
export function clearGuardian(storage: Storage, stationId: string): void {
  try {
    storage.removeItem(guardianKeyName(stationId));
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}
