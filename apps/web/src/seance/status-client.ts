// `GET /api/seance/status` (D53). Never throws; the token goes in a Bearer header, never the URL.
import { SeanceStatusResponseSchema } from "@keen/engine/switchboard";
export type StatusResult = "live" | "ended" | "unauthorized" | "failed";
export async function fetchSeanceStatus(fetchFn: typeof fetch, token: string): Promise<StatusResult> {
  try {
    const response = await fetchFn("/api/seance/status", { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
    if (response.status === 401) return "unauthorized";
    const parsed = SeanceStatusResponseSchema.safeParse(await response.json().catch(() => null));
    return response.ok && parsed.success ? parsed.data.state : "failed";
  } catch {
    return "failed";
  }
}
