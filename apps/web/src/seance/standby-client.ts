// `GET /api/guardian/live` for a paired browser (D24). Never throws. The key goes in a Bearer header.
import { GuardianLiveResponseSchema } from "@keen/engine/switchboard";
export type LiveResult =
  | Readonly<{ kind: "live"; sessionId: string; token: string; expiresAt: number }>
  | Readonly<{ kind: "idle" }>
  | Readonly<{ kind: "unauthorized" }>
  | Readonly<{ kind: "failed" }>;
export async function fetchLive(fetchFn: typeof fetch, guardianKey: string): Promise<LiveResult> {
  try {
    const response = await fetchFn("/api/guardian/live", { headers: { authorization: `Bearer ${guardianKey}` }, cache: "no-store" });
    if (response.status === 401) return { kind: "unauthorized" };
    const parsed = GuardianLiveResponseSchema.safeParse(await response.json().catch(() => null));
    if (!response.ok || !parsed.success) return { kind: "failed" };
    const body = parsed.data;
    return body.live ? { kind: "live", sessionId: body.sessionId, token: body.guardianToken, expiresAt: body.expiresAt } : { kind: "idle" };
  } catch {
    return { kind: "failed" };
  }
}
