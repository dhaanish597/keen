import { z } from "zod";
import { LangSchema, type Lang } from "@keen/engine";
import { StationCreateResponseSchema } from "@keen/engine/switchboard";

export const STATION_KEY = "keen.station";

export const StoredStationSchema = z
  .object({ stationId: z.string().min(1), credential: z.string().min(1), nickname: z.string().min(1), lang: LangSchema })
  .strict();
export type StoredStation = z.infer<typeof StoredStationSchema>;

export type CreateStationResult =
  | Readonly<{ ok: true; station: StoredStation }>
  | Readonly<{ ok: false; reason: "network" | "rejected" | "rate_limited" | "invalid" }>;

/** Registers this station with the family service (`POST /api/stations`). Never throws. */
export async function createStation(
  fetchFn: typeof fetch,
  request: Readonly<{ nickname: string; lang: Lang }>,
): Promise<CreateStationResult> {
  let response: Response;
  try {
    response = await fetchFn("/api/stations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    });
  } catch {
    return { ok: false, reason: "network" };
  }
  if (response.status === 429) return { ok: false, reason: "rate_limited" };
  if (!response.ok) return { ok: false, reason: "rejected" };
  const parsed = StationCreateResponseSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { stationId, stationCredential, nickname, lang } = parsed.data;
  return { ok: true, station: { stationId, credential: stationCredential, nickname, lang } };
}

export function saveStation(storage: Storage, station: StoredStation): void {
  try {
    storage.setItem(STATION_KEY, JSON.stringify(station));
  } catch {
    // Storage refused: the station works for this page and setup can be repeated.
  }
}

export function loadStation(storage: Storage): StoredStation | null {
  try {
    const raw = storage.getItem(STATION_KEY);
    if (raw === null) return null;
    const parsed = StoredStationSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
    storage.removeItem(STATION_KEY);
  } catch {
    try {
      storage.removeItem(STATION_KEY);
    } catch {
      // Nothing more to do with a broken storage.
    }
  }
  return null;
}

export function clearStation(storage: Storage): void {
  try {
    storage.removeItem(STATION_KEY);
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}
