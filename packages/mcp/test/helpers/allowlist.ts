// The allowlist as a test oracle: which paths the code under test may touch.
export const ROOT = "/repo";
export const LEX = `${ROOT}/packages/engine/lexicon`;
export const DATA = `${ROOT}/packages/corpus/data`;
export function insideAllowlist(path: string): boolean {
  if (path === ROOT) return true; // realpath of the checkout root, to anchor the checks
  const norm = path.replace(/\/+$/, "");
  return (
    norm === LEX ||
    norm.startsWith(`${LEX}/`) ||
    norm === `${DATA}/train` ||
    norm.startsWith(`${DATA}/train/`) ||
    norm === `${DATA}/dev` ||
    norm.startsWith(`${DATA}/dev/`) ||
    norm === `${DATA}/split-manifest.json`
  );
}
