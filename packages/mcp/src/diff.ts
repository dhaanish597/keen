// A small unified diff (3 lines of context) for propose_lexicon_phrase. Pure. Texts are
// newline-terminated files; an empty string is a file with no lines.
type Mark = " " | "-" | "+";
interface Op {
  readonly mark: Mark;
  readonly text: string;
}
const CONTEXT = 3;
function toLines(text: string): readonly string[] {
  return text === "" ? [] : text.replace(/\n$/, "").split("\n");
}
// Longest-common-subsequence table over suffixes: table[i][j] is the length for a[i..], b[j..].
function lcsTable(a: readonly string[], b: readonly string[]): readonly Uint32Array[] {
  const table = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      const row = table[i] as Uint32Array;
      const below = table[i + 1] as Uint32Array;
      row[j] = a[i] === b[j] ? (below[j + 1] as number) + 1 : Math.max(below[j] as number, row[j + 1] as number);
    }
  }
  return table;
}
function middleOps(a: readonly string[], b: readonly string[]): readonly Op[] {
  const table = lcsTable(a, b);
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      ops.push({ mark: " ", text: a[i] as string });
      i += 1;
      j += 1;
    } else if (j < b.length && (i === a.length || (table[i]?.[j + 1] as number) >= (table[i + 1]?.[j] as number))) {
      ops.push({ mark: "+", text: b[j] as string });
      j += 1;
    } else {
      ops.push({ mark: "-", text: a[i] as string });
      i += 1;
    }
  }
  return ops;
}
// The common prefix and suffix are context; only the middle needs the table.
function editScript(a: readonly string[], b: readonly string[]): readonly Op[] {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1;
  const same = (rows: readonly string[]): Op[] => rows.map((text) => ({ mark: " ", text }));
  return [
    ...same(a.slice(0, head)),
    ...middleOps(a.slice(head, a.length - tail), b.slice(head, b.length - tail)),
    ...same(a.slice(a.length - tail)),
  ];
}
function hunkRanges(ops: readonly Op[]): readonly { start: number; end: number }[] {
  const ranges: { start: number; end: number }[] = [];
  ops.forEach((op, i) => {
    if (op.mark === " ") return;
    const start = Math.max(0, i - CONTEXT);
    const end = Math.min(ops.length, i + CONTEXT + 1);
    const last = ranges.at(-1);
    if (last !== undefined && start <= last.end) last.end = end;
    else ranges.push({ start, end });
  });
  return ranges;
}
function countMarks(ops: readonly Op[], from: number, to: number, ...marks: Mark[]): number {
  return ops.slice(from, to).filter((op) => marks.includes(op.mark)).length;
}
function hunkText(ops: readonly Op[], range: { start: number; end: number }): string {
  const oldBefore = countMarks(ops, 0, range.start, " ", "-");
  const newBefore = countMarks(ops, 0, range.start, " ", "+");
  const oldLen = countMarks(ops, range.start, range.end, " ", "-");
  const newLen = countMarks(ops, range.start, range.end, " ", "+");
  const oldStart = oldLen === 0 ? oldBefore : oldBefore + 1;
  const newStart = newLen === 0 ? newBefore : newBefore + 1;
  const body = ops.slice(range.start, range.end).map((op) => `${op.mark}${op.text}`);
  return [`@@ -${oldStart},${oldLen} +${newStart},${newLen} @@`, ...body].join("\n");
}
// "" when the texts are equal, else the unified diff of `path`.
export function unifiedDiff(from: string, to: string, path: string): string {
  const ops = editScript(toLines(from), toLines(to));
  const ranges = hunkRanges(ops);
  if (ranges.length === 0) return "";
  return [`--- a/${path}`, `+++ b/${path}`, ...ranges.map((range) => hunkText(ops, range))].join("\n") + "\n";
}
