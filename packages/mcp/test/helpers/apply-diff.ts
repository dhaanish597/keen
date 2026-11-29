// Applies a unified diff made by src/diff.ts, so a test can check that it reproduces the target.
export function applyUnifiedDiff(diff: string, original: string): string {
  if (diff === "") return original;
  const source = original === "" ? [] : original.replace(/\n$/, "").split("\n");
  const out: string[] = [];
  let cursor = 0;
  const rows = diff.replace(/\n$/, "").split("\n").slice(2); // skip the ---/+++ header
  for (const row of rows) {
    const header = /^@@ -(\d+),(\d+) \+(\d+),(\d+) @@$/.exec(row);
    if (header !== null) {
      const start = Number(header[1]) - (Number(header[2]) === 0 ? 0 : 1);
      while (cursor < start) out.push(source[cursor++] as string);
      continue;
    }
    const mark = row[0];
    const text = row.slice(1);
    if (mark === " ") {
      if (source[cursor] !== text) throw new Error("context mismatch");
      out.push(source[cursor++] as string);
    } else if (mark === "-") {
      if (source[cursor] !== text) throw new Error("removal mismatch");
      cursor += 1;
    } else if (mark === "+") out.push(text);
    else throw new Error("bad diff row");
  }
  while (cursor < source.length) out.push(source[cursor++] as string);
  return out.length === 0 ? "" : `${out.join("\n")}\n`;
}
