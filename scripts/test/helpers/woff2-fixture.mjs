// Builds a tiny WOFF2 file holding a cmap (format 12 or 4) and optional dummy tables, so tests can
// give check-fonts a font with exactly the glyphs they choose. Not a usable font: no glyph data.
import { brotliCompressSync } from "node:zlib";
const u16 = (n) => Buffer.from([(n >> 8) & 0xff, n & 0xff]);
const u32 = (n) => Buffer.from([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);
function runs(codePoints) {
  const sorted = [...new Set(codePoints)].sort((a, b) => a - b);
  const out = [];
  for (const c of sorted) {
    const last = out.at(-1);
    if (last && last[1] + 1 === c) last[1] = c;
    else out.push([c, c]);
  }
  return out;
}
function cmap12(codePoints) {
  const groups = runs(codePoints);
  let glyph = 1;
  const body = Buffer.concat(groups.map(([s, e]) => { const g = Buffer.concat([u32(s), u32(e), u32(glyph)]); glyph += e - s + 1; return g; }));
  const sub = Buffer.concat([u16(12), u16(0), u32(16 + body.length), u32(0), u32(groups.length), body]);
  return Buffer.concat([u16(0), u16(1), u16(3), u16(10), u32(12), sub]);
}
function cmap4(codePoints) {
  const groups = runs(codePoints.filter((c) => c < 0xffff)).concat([[0xffff, 0xffff]]);
  const n = groups.length;
  let glyph = 1;
  const deltas = groups.map(([s, e]) => { const d = (glyph - s) & 0xffff; glyph += e - s + 1; return d; });
  deltas[n - 1] = 1;
  const body = Buffer.concat([
    u16(n * 2), u16(0), u16(0), u16(0),
    ...groups.map(([, e]) => u16(e)), u16(0), ...groups.map(([s]) => u16(s)), ...deltas.map(u16), ...groups.map(() => u16(0)),
  ]);
  const sub = Buffer.concat([u16(4), u16(6 + body.length), u16(0), body]);
  return Buffer.concat([u16(0), u16(1), u16(3), u16(1), u32(12), sub]);
}
function base128(n) {
  const out = [n & 0x7f];
  for (let v = n >>> 7; v > 0; v >>>= 7) out.unshift((v & 0x7f) | 0x80);
  return Buffer.from(out);
}
const INDEX = { cmap: 0, GDEF: 26, GPOS: 27, GSUB: 28, fvar: 47 };
/** `tables` is an optional list of extra tags, each stored with 4 dummy bytes. */
export function buildWoff2(codePoints, { format = 12, tables = [] } = {}) {
  const parts = [["cmap", format === 4 ? cmap4(codePoints) : cmap12(codePoints)], ...tables.map((tag) => [tag, Buffer.from([1, 2, 3, 4])])];
  const directory = Buffer.concat(parts.map(([tag, data]) => Buffer.concat([Buffer.from([INDEX[tag]]), base128(data.length)])));
  const compressed = brotliCompressSync(Buffer.concat(parts.map(([, data]) => data)));
  const header = Buffer.concat([
    Buffer.from("wOF2"), u32(0x00010000), u32(0), u16(parts.length), u16(0), u32(0), u32(compressed.length),
    u16(1), u16(0), u32(0), u32(0), u32(0), u32(0), u32(0),
  ]);
  const file = Buffer.concat([header, directory, compressed]);
  file.writeUInt32BE(file.length, 8);
  return file;
}
