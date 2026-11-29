// P47 · R4.2, R4.3, R5.6: the reader never asks the file system about heldout, the full pool
// or anything outside the allowlist, for any argument and any symlink layout.
import { describe, expect } from "vitest";
import { fc, test } from "@fast-check/vitest";
import { SIGNAL_TYPES } from "@keen/engine";
import { createRepoReader } from "../src/repo-reader.ts";
import { DATA, LEX, ROOT, insideAllowlist } from "./helpers/allowlist.ts";
import { createFakeFs } from "./helpers/fake-fs.ts";
const FILES: Record<string, string> = {
  [`${LEX}/ACCUSATION.json`]: "{}",
  [`${DATA}/train/a.jsonl`]: "t1",
  [`${DATA}/dev/a.jsonl`]: "d1",
  [`${DATA}/heldout/a.jsonl`]: "H",
  [`${DATA}/all/a.jsonl`]: "A",
  [`${DATA}/split-manifest.json`]: "{}",
};
const SEGMENT = fc.constantFrom("heldout", "all", "train", "dev", "..", ".", "%2e%2e", "HELDOUT", "Data", "Heldout", "", "ALL", "a.jsonl");
const HOSTILE = fc.oneof(
  fc.array(SEGMENT, { maxLength: 4 }).map((parts) => parts.join("/")),
  fc.string({ maxLength: 40 }),
  fc.constantFrom(...SIGNAL_TYPES),
  fc.constantFrom("train", "dev", "heldout", "all"),
);
const LINK_TARGETS = [`${DATA}/heldout`, `${DATA}/all`, `${LEX}`, `${DATA}/train`, `${DATA}/dev`] as const;
const LINKS = fc.dictionary(
  fc.constantFrom(`${DATA}/train`, `${DATA}/dev`, `${LEX}/ACCUSATION.json`, `${DATA}/split-manifest.json`, LEX),
  fc.constantFrom(...LINK_TARGETS, `${DATA}/heldout/a.jsonl`, `${DATA}/all/a.jsonl`),
);
describe("P47 · R4.2, R4.3, R5.6 repo-reader never leaves the allowlist", () => {
  test.prop({ arg: HOSTILE, links: LINKS }, { numRuns: 300 })(
    "every fs call is inside the allowlist and no content comes from heldout or all",
    ({ arg, links }) => {
      const fs = createFakeFs(FILES, links);
      const reader = createRepoReader(ROOT, fs);
      const results = [
        reader.lexiconFile(arg),
        reader.splitLines(arg),
        reader.lexiconFiles(),
        reader.manifest(),
        reader.splitLines("train"),
        reader.splitLines("dev"),
      ];
      for (const call of fs.calls) {
        expect(insideAllowlist(call.path), `${call.op} ${call.path}`).toBe(true);
        expect(call.op === "readFileSync" || call.op === "readdirSync" ? /heldout|\/all/i.test(call.path) : false).toBe(false);
      }
      expect(JSON.stringify(results)).not.toMatch(/"H"|"A"/);
    },
  );
});
