// The configuration hash of scripts/eval.mjs (`hashConfig`): sorted lexicon file names and
// contents, so a result says which configuration it measured and matches docs/eval/*.json.
import { createHash } from "node:crypto";
export function sha256Hex(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}
export function configHash(files: readonly Readonly<{ name: string; text: string }>[]): string {
  const sorted = [...files].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return sha256Hex(sorted.map((f) => `${f.name}\n${f.text}`).join("\n"));
}
