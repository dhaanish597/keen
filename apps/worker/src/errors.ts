// The one place an API error body is built (ops-hardening R7.1). Every sentence is an
// `api.error.*` English string from the shared locale file; no caller text or exception message
// can reach it, because the only input is a key.
import { LOCALES } from "@keen/engine/switchboard";
import type { LocaleKey } from "@keen/engine/switchboard";
export type ApiErrorKey = Extract<LocaleKey, `api.error.${string}`>;
export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 410 | 413 | 415 | 426 | 429 | 500 | 503;
const EN = LOCALES.en;
const API_KEYS = (Object.keys(EN) as LocaleKey[]).filter((key): key is ApiErrorKey => key.startsWith("api.error."));
/** Every sentence the API may send as `error`. */
export const API_ERROR_STRINGS: readonly string[] = API_KEYS.map((key) => EN[key]);
// Specific sentences the pairing routes send for a used, expired or full code (guardian-switchboard).
// They are calm, fixed, caller-free strings, so the envelope accepts them as they are.
const PAIRING_KEYS: readonly LocaleKey[] = ["taar.telegram.used", "taar.telegram.expired", "taar.telegram.full"];
export const ENVELOPE_STRINGS: readonly string[] = [...API_ERROR_STRINGS, ...PAIRING_KEYS.map((key) => EN[key])];
const BY_STATUS: Readonly<Record<number, ApiErrorKey>> = {
  400: "api.error.bad_request", 401: "api.error.unauthorized", 403: "api.error.forbidden", 404: "api.error.not_found",
  410: "api.error.ended", 413: "api.error.too_large", 415: "api.error.unsupported", 426: "api.error.unsupported",
  429: "api.error.rate_limited", 503: "api.error.not_ready",
};
export function defaultKeyFor(status: number): ApiErrorKey {
  return BY_STATUS[status] ?? (status >= 500 ? "api.error.server" : "api.error.bad_request");
}
export function envelope(key: ApiErrorKey): { ok: false; error: string } {
  return { ok: false, error: EN[key] };
}
export function apiError(status: ErrorStatus, key: ApiErrorKey): Response {
  return Response.json(envelope(key), { status });
}
