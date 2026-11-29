// Graveyard requests (replay-graveyard 7.4, 10.1). Never throws: a failure is a value the UI can show.
// The list needs no login. A submission carries the station token of the current session and the
// tombstone body exactly as the user saw it in the preview.
import { GraveyardPageSchema, TombstoneIdSchema, type GraveyardPage, type TombstoneSubmit } from "@keen/engine";
import { z } from "zod";
export type FetchPageResult =
  | Readonly<{ ok: true; page: GraveyardPage }>
  | Readonly<{ ok: false; reason: "network" | "rejected" | "invalid" }>;
export type SubmitResult =
  | Readonly<{ ok: true; id: string }>
  | Readonly<{ ok: false; reason: "network" | "unauthorized" | "rate_limited" | "rejected" | "invalid" }>;
const CreatedSchema = z.object({ ok: z.literal(true), id: TombstoneIdSchema, status: z.literal("pending") }).strict();
async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}
/** One page of approved tombstones, newest first. `cursor` is the `nextCursor` of the previous page. */
export async function fetchGraveyard(fetchFn: typeof fetch, cursor: string | null): Promise<FetchPageResult> {
  const url = cursor === null ? "/api/graveyard" : `/api/graveyard?cursor=${encodeURIComponent(cursor)}`;
  let response: Response;
  try {
    response = await fetchFn(url, { method: "GET" });
  } catch {
    return { ok: false, reason: "network" };
  }
  if (!response.ok) return { ok: false, reason: "rejected" };
  const parsed = GraveyardPageSchema.safeParse(await readJson(response));
  return parsed.success ? { ok: true, page: parsed.data } : { ok: false, reason: "invalid" };
}
/** `POST /api/graveyard`. The tombstone is keys and numbers only, so nothing from the call leaves the device. */
export async function submitTombstone(fetchFn: typeof fetch, stationToken: string, body: TombstoneSubmit): Promise<SubmitResult> {
  let response: Response;
  try {
    response = await fetchFn("/api/graveyard", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${stationToken}` },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, reason: "network" };
  }
  if (response.status === 401) return { ok: false, reason: "unauthorized" };
  if (response.status === 429) return { ok: false, reason: "rate_limited" };
  if (!response.ok) return { ok: false, reason: "rejected" };
  const parsed = CreatedSchema.safeParse(await readJson(response));
  return parsed.success ? { ok: true, id: parsed.data.id } : { ok: false, reason: "invalid" };
}
