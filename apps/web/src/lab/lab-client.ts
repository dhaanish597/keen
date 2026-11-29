// `GET /api/lab` (ops-hardening 11.1, 11.3). Never throws: a failure is a value the page can show.
import { LabResponseSchema, type LabResponse } from "@keen/engine";
export type FetchLabResult =
  | Readonly<{ ok: true; lab: LabResponse }>
  | Readonly<{ ok: false; reason: "busy" | "down" }>;
async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}
export async function fetchLab(fetchFn: typeof fetch): Promise<FetchLabResult> {
  let response: Response;
  try {
    response = await fetchFn("/api/lab", { method: "GET" });
  } catch {
    return { ok: false, reason: "down" };
  }
  if (response.status === 429) return { ok: false, reason: "busy" };
  if (!response.ok) return { ok: false, reason: "down" };
  const parsed = LabResponseSchema.safeParse(await readJson(response));
  return parsed.success ? { ok: true, lab: parsed.data } : { ok: false, reason: "down" };
}
