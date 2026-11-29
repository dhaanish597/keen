// An in-memory file system for the reader tests. Every call is recorded, so a test can
// assert which paths the code under test touched. `links` maps a path to its target.
import type { FsLike } from "../../src/repo-reader.ts";
export interface FakeFs extends FsLike {
  readonly calls: readonly Readonly<{ op: string; path: string }>[];
  readonly writes: readonly string[];
}
function resolveLinks(path: string, links: Readonly<Record<string, string>>): string {
  const parts = path.split("/").filter((p) => p !== "");
  let built = "";
  for (const part of parts) {
    built = `${built}/${part}`;
    const target = links[built];
    if (target !== undefined) built = resolveLinks(target, links);
  }
  return built === "" ? "/" : built;
}
export function createFakeFs(
  files: Readonly<Record<string, string>>,
  links: Readonly<Record<string, string>> = {},
): FakeFs {
  const calls: { op: string; path: string }[] = [];
  const exists = (real: string): boolean =>
    Object.hasOwn(files, real) || Object.keys(files).some((f) => f.startsWith(`${real}/`));
  const note = (op: string, path: string): string => {
    calls.push({ op, path });
    return resolveLinks(path, links);
  };
  return {
    calls,
    writes: [],
    readFileSync(path) {
      const real = note("readFileSync", path);
      const text = files[real];
      if (text === undefined) throw new Error("ENOENT");
      return text;
    },
    readdirSync(path) {
      const real = note("readdirSync", path);
      if (!exists(real) || Object.hasOwn(files, real)) throw new Error("ENOENT");
      const names = Object.keys(files)
        .filter((f) => f.startsWith(`${real}/`))
        .map((f) => f.slice(real.length + 1).split("/")[0] as string);
      return [...new Set(names)].sort();
    },
    existsSync(path) {
      return exists(note("existsSync", path));
    },
    realpathSync(path) {
      const real = note("realpathSync", path);
      if (!exists(real)) throw new Error("ENOENT");
      return real;
    },
  };
}
