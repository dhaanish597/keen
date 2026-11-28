export type HealthState =
  | { status: "checking" }
  | { status: "up"; version: string }
  | { status: "down"; reason: string };

type HealthBody = { ok?: unknown; version?: unknown };

// Reads /api/health from the same origin. Never throws: network and shape
// errors become a "down" state the UI can show.
export async function fetchHealth(fetchFn: typeof fetch = fetch): Promise<HealthState> {
  try {
    const res = await fetchFn("/api/health");
    if (!res.ok) return { status: "down", reason: `HTTP ${res.status}` };
    const body = (await res.json()) as HealthBody;
    if (body.ok !== true || typeof body.version !== "string") {
      return { status: "down", reason: "Unexpected response" };
    }
    return { status: "up", version: body.version };
  } catch {
    return { status: "down", reason: "Network error" };
  }
}
