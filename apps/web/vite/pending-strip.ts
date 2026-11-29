// Build-time gate for model-drafted Hindi and Tamil (calm-accessibility 2.2, R9.1, P52). `bundle.ts`
// hides pending strings at runtime, but `import.meta.glob` still puts every value in the bundle, so
// the production build drops them from the JSON itself. VITE_SHOW_PENDING=true keeps them.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Plugin } from "vite";
export type Lang = "hi" | "ta";
/** The entries of `map` that are not pending for `lang`. Pure: the input is not changed. */
export function stripPending(map: Readonly<Record<string, string>>, lang: Lang, pending: ReadonlySet<string>): Readonly<Record<string, string>> {
  return Object.fromEntries(Object.entries(map).filter(([key]) => !pending.has(`${lang}.${key}`)));
}
const LOCALE_FILE = /[\\/]locales[\\/](hi|ta)\.json$/;
function readPending(folder: string): ReadonlySet<string> {
  const path = join(folder, "pending.json");
  if (!existsSync(path)) return new Set();
  const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(parsed) || parsed.some((entry) => typeof entry !== "string")) {
    throw new Error(`${path} must be an array of "<lang>.<key>" strings`);
  }
  return new Set(parsed as string[]);
}
export function pendingStrip(): Plugin {
  return {
    name: "keen:pending-strip",
    apply: "build",
    enforce: "pre",
    transform(code: string, id: string) {
      if (process.env.VITE_SHOW_PENDING === "true") return null;
      const match = LOCALE_FILE.exec(id.split("?")[0] ?? id);
      if (match === null) return null;
      const lang = match[1] as Lang;
      const parsed: unknown = JSON.parse(code);
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(`${id} must be a flat object`);
      const stripped = stripPending(parsed as Record<string, string>, lang, readPending(dirname(id)));
      return { code: JSON.stringify(stripped), map: null };
    },
  };
}
