import { z } from "zod";
import { LangSchema } from "@keen/engine";

export const SETTINGS_KEY = "keen.settings";

export const SoundSettingSchema = z.enum(["calm", "full", "off"]);
export type SoundSetting = z.infer<typeof SoundSettingSchema>;

export const SettingsSchema = z
  .object({
    consent: z.object({ version: z.int(), at: z.string() }).strict().nullable(),
    lang: LangSchema,
    forParent: z.boolean(),
    calm: z.boolean(),
    sound: SoundSettingSchema,
  })
  .strict();
export type Settings = z.infer<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  consent: null,
  lang: "en",
  forParent: false,
  calm: false,
  sound: "full",
};

export type ParsedSettings = Readonly<{ settings: Settings; reset: boolean }>;

/** A missing value is the defaults. A value that is not valid JSON or not the schema is reset. */
export function parseSettings(raw: string | null): ParsedSettings {
  if (raw === null) return { settings: DEFAULT_SETTINGS, reset: false };
  try {
    const parsed = SettingsSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return { settings: parsed.data, reset: false };
  } catch {
    // Not JSON: fall through to the reset below.
  }
  return { settings: DEFAULT_SETTINGS, reset: true };
}

/** "A parent" turns calm mode on and Sound to Calm; "me" turns calm off and Sound to Full. */
export function applyForWhom(settings: Settings, forParent: boolean): Settings {
  return { ...settings, forParent, calm: forParent, sound: forParent ? "calm" : "full" };
}

export type SettingsStore = Readonly<{
  get(): Settings;
  update(patch: Partial<Settings>): void;
  subscribe(listener: () => void): () => void;
}>;

function readRaw(storage: Storage): string | null {
  try {
    return storage.getItem(SETTINGS_KEY);
  } catch {
    return null;
  }
}

function writeRaw(storage: Storage, settings: Settings): void {
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage refused (private mode or full): the settings stay in memory for this page.
  }
}

export function createSettingsStore(storage: Storage): SettingsStore {
  const first = parseSettings(readRaw(storage));
  let current = first.settings;
  if (first.reset) writeRaw(storage, current);
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    update(patch) {
      const next = SettingsSchema.safeParse({ ...current, ...patch });
      if (!next.success) return;
      current = next.data;
      writeRaw(storage, current);
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
