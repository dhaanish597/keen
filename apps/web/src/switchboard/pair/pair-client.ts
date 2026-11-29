// `POST /api/pair` from the browser. Never throws; the page maps the result to a calm message.
import { PairResponseSchema } from "@keen/engine/switchboard";
import type { Lang } from "@keen/engine";
import type { StoredGuardian } from "../guardian-store.ts";
export type PairResult =
  | Readonly<{ ok: true; guardian: StoredGuardian }>
  | Readonly<{ ok: false; reason: "expired" | "used_or_full" | "rate" | "network" }>;
export async function pairThisBrowser(fetchFn: typeof fetch, code: string, lang: Lang): Promise<PairResult> {
  let response: Response;
  try {
    response = await fetchFn("/api/pair", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, lang }),
    });
  } catch {
    return { ok: false, reason: "network" };
  }
  if (response.status === 410) return { ok: false, reason: "expired" };
  if (response.status === 409) return { ok: false, reason: "used_or_full" };
  if (response.status === 429) return { ok: false, reason: "rate" };
  const parsed = PairResponseSchema.safeParse(await response.json().catch(() => null));
  if (!response.ok || !parsed.success) return { ok: false, reason: "network" };
  const { stationId, gid, guardianKey, nickname } = parsed.data;
  return { ok: true, guardian: { stationId, gid, guardianKey, nickname, lang } };
}
/** The pairing code in `#c=<code>`, or null when the fragment has none that could be valid. */
export function codeFromHash(hash: string): string | null {
  const code = new URLSearchParams(hash.replace(/^#/, "")).get("c");
  return code !== null && /^[A-Za-z0-9_-]{1,64}$/.test(code) ? code : null;
}
