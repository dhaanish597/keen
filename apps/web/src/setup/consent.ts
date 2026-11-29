import type { Lang } from "@keen/engine";
import type { Settings } from "../settings/settings-store.ts";

/** Raise this when the consent text changes: everyone is asked again. */
export const CONSENT_VERSION = 1;

export function needsConsent(consent: Settings["consent"]): boolean {
  return consent === null || consent.version !== CONSENT_VERSION;
}

export function consentRecord(now: Date): NonNullable<Settings["consent"]> {
  return { version: CONSENT_VERSION, at: now.toISOString() };
}

/** The first browser language we speak (en, hi or ta), else English. */
export function browserLang(languages: readonly string[]): Lang {
  for (const tag of languages) {
    const base = tag.toLowerCase().split("-")[0];
    if (base === "hi" || base === "ta" || base === "en") return base;
  }
  return "en";
}
