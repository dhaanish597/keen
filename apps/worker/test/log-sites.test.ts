// ops-hardening R7.4 and PRIVACY.md "closed set of fields": every line the Worker writes goes through log(), whose schema has no
// field for content. A direct console call would bypass it (privacy audit L6).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
const SRC = join(__dirname, "..", "src");
function files(dir: string): readonly string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith(".ts") ? [path] : [];
  });
}
describe("log sites", () => {
  it("no source file except log.ts calls console directly", () => {
    const offenders = files(SRC)
      .filter((path) => !path.endsWith(join("src", "log.ts")))
      .filter((path) => /\bconsole\s*\.\s*\w+/.test(readFileSync(path, "utf8")) || /\bconsole\.(log|warn|error|info|debug)\b/.test(readFileSync(path, "utf8")))
      .map((path) => path.slice(SRC.length + 1));
    expect(offenders).toEqual([]);
  });
});
