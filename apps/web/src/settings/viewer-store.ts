import { z } from "zod";
import { LangSchema } from "@keen/engine";
import { DEFAULT_SETTINGS, SoundSettingSchema, type Settings, type SettingsStore } from "./settings-store.ts";
export const VIEWER_KEY = "keen.viewer";
// Sound is here because the séance's keen plays on the guardian's device and has its own Sound setting.
export const ViewerSettingsSchema = z.object({ lang: LangSchema, calm: z.boolean(), sound: SoundSettingSchema }).strict();
export type ViewerSettings = z.infer<typeof ViewerSettingsSchema>;
export const DEFAULT_VIEWER: ViewerSettings = { lang: "en", calm: false, sound: DEFAULT_SETTINGS.sound };
export type ParsedViewer = Readonly<{ settings: ViewerSettings; reset: boolean }>;
/** A missing value is the defaults; one that is not JSON or not the schema is reset to them. */
export function parseViewer(raw: string | null): ParsedViewer {
  if (raw === null) return { settings: DEFAULT_VIEWER, reset: false };
  try {
    const parsed = ViewerSettingsSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return { settings: parsed.data, reset: false };
  } catch {
    // Not JSON: reset below.
  }
  return { settings: DEFAULT_VIEWER, reset: true };
}
export type StorageEvents = Readonly<{
  addEventListener: (type: "storage", handler: (event: { key: string | null }) => void) => void;
}>;
function readRaw(storage: Storage): string | null {
  try {
    return storage.getItem(VIEWER_KEY);
  } catch {
    return null;
  }
}
function writeRaw(storage: Storage, viewer: ViewerSettings): void {
  try {
    storage.setItem(VIEWER_KEY, JSON.stringify(viewer));
  } catch {
    // Storage refused: the choice stays in memory for this page.
  }
}
const asSettings = (viewer: ViewerSettings): Settings => ({ ...DEFAULT_SETTINGS, ...viewer });
/**
 * The viewer scope behind the same `SettingsStore` interface as the station, so shared screens (the
 * Sound setting, the séance menu) work unchanged. Only lang, calm and sound are kept; consent and
 * forParent belong to the station.
 */
export function createViewerStore(storage: Storage, events?: StorageEvents): SettingsStore {
  const first = parseViewer(readRaw(storage));
  let viewer = first.settings;
  let view = asSettings(viewer);
  if (first.reset) writeRaw(storage, viewer);
  const listeners = new Set<() => void>();
  const notify = (): void => { for (const listener of [...listeners]) listener(); };
  const adopt = (next: ViewerSettings): void => { viewer = next; view = asSettings(next); };
  events?.addEventListener("storage", (event) => {
    if (event.key !== VIEWER_KEY && event.key !== null) return;
    adopt(parseViewer(readRaw(storage)).settings);
    notify();
  });
  return {
    get: () => view,
    update(patch) {
      const next = ViewerSettingsSchema.safeParse({ lang: patch.lang ?? viewer.lang, calm: patch.calm ?? viewer.calm, sound: patch.sound ?? viewer.sound });
      if (!next.success) return;
      if (patch.lang === undefined && patch.calm === undefined && patch.sound === undefined) return;
      adopt(next.data);
      writeRaw(storage, viewer);
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
