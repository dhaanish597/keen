// R1.2: nothing in packages/mcp/src can reach the network, and a test fails if it can.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
const SRC = join(import.meta.dirname, "..", "src");
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? sourceFiles(join(dir, entry.name)) : entry.name.endsWith(".ts") ? [join(dir, entry.name)] : [],
  );
}
const BANNED_IMPORT = /from\s+["'](?:node:)?(?:https?|net|dgram|tls|http2|dns|child_process|undici)["']|require\(\s*["'](?:node:)?(?:https?|net|dgram|tls|http2|dns|child_process|undici)["']\s*\)|import\(\s*["'](?:node:)?(?:https?|net|dgram|tls|http2|dns|child_process|undici)["']/;
const BANNED_CALL = /(?<![\w.])fetch\s*\(|globalThis\.fetch|XMLHttpRequest|new\s+WebSocket/;
describe("no network in keen-mcp", () => {
  const files = sourceFiles(SRC);
  it("scans at least the entry files", () => {
    expect(files.length).toBeGreaterThanOrEqual(3);
  });
  it.each(files.map((f) => [f.slice(SRC.length + 1), f] as const))("%s has no network import or call", (_name, file) => {
    const text = readFileSync(file, "utf8");
    expect(text).not.toMatch(BANNED_IMPORT);
    expect(text).not.toMatch(BANNED_CALL);
  });
});
describe("no file writes in keen-mcp", () => {
  const WRITE_API = /\b(writeFile|writeFileSync|appendFile|appendFileSync|rename|renameSync|unlink|unlinkSync|rm|rmSync|mkdir|mkdirSync|copyFile|copyFileSync|createWriteStream)\b/;
  it.each(sourceFiles(SRC).map((f) => [f.slice(SRC.length + 1), f] as const))("%s has no write call", (_name, file) => {
    expect(readFileSync(file, "utf8")).not.toMatch(WRITE_API);
  });
  it("only deps.ts imports node:fs", () => {
    const importing = sourceFiles(SRC).filter((f) => /from\s+["'](?:node:)?fs["']/.test(readFileSync(f, "utf8")));
    expect(importing.map((f) => f.slice(SRC.length + 1))).toEqual(["deps.ts"]);
  });
});
