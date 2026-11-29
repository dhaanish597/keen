// The station's three family calls: a fresh pairing code, who is paired, and unpairing one guardian.
import { PairingCodeResponseSchema, StationMeResponseSchema, type GuardianSummary, type PairingCodeResponse } from "@keen/engine/switchboard";
const auth = (credential: string): Record<string, string> => ({ authorization: `Bearer ${credential}` });
async function json(fetchFn: typeof fetch, url: string, init: RequestInit): Promise<unknown> {
  try {
    const response = await fetchFn(url, init);
    return response.ok ? await response.json().catch(() => null) : null;
  } catch {
    return null;
  }
}
export async function fetchPairingCode(fetchFn: typeof fetch, credential: string): Promise<PairingCodeResponse | null> {
  const parsed = PairingCodeResponseSchema.safeParse(
    await json(fetchFn, "/api/stations/me/pairing-codes", { method: "POST", headers: auth(credential) }),
  );
  return parsed.success ? parsed.data : null;
}
export async function fetchGuardians(fetchFn: typeof fetch, credential: string): Promise<readonly GuardianSummary[] | null> {
  const parsed = StationMeResponseSchema.safeParse(await json(fetchFn, "/api/stations/me", { headers: auth(credential) }));
  return parsed.success ? parsed.data.guardians : null;
}
export async function unpairGuardian(fetchFn: typeof fetch, credential: string, gid: string): Promise<boolean> {
  const body = await json(fetchFn, `/api/stations/me/guardians/${encodeURIComponent(gid)}`, { method: "DELETE", headers: auth(credential) });
  return body !== null;
}
