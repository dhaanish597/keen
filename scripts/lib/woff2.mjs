// A small WOFF2 reader: the table tags and the set of code points in the character map. cmap is never
// transformed in WOFF2, so decompressing the one Brotli stream and slicing it is enough (no glyph
// decoding). It lets check-fonts read the real output files without a font library.
import { brotliDecompressSync } from "node:zlib";
const KNOWN_TAGS = [
  "cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep", "CFF ", "VORG", "EBDT", "EBLC",
  "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea", "vmtx", "BASE", "GDEF", "GPOS", "GSUB", "EBSC", "JSTF", "MATH", "CBDT", "CBLC",
  "COLR", "CPAL", "SVG ", "sbix", "acnt", "avar", "bdat", "bloc", "bsln", "cvar", "fdsc", "feat", "fmtx", "fvar", "gvar", "hsty", "just",
  "lcar", "mort", "morx", "opbd", "prop", "trak", "Zapf", "Silf", "Glat", "Gloc", "Feat", "Sill",
];
function readBase128(bytes, at) {
  let value = 0;
  for (let i = 0; i < 5; i += 1) {
    const byte = bytes[at.pos++];
    if (byte === undefined) throw new Error("WOFF2: table directory ends early");
    value = value * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) return value;
  }
  throw new Error("WOFF2: bad UIntBase128");
}
function readDirectory(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 48 || view.getUint32(0) !== 0x774f4632) throw new Error("not a WOFF2 file");
  const count = view.getUint16(12);
  const at = { pos: 48 };
  const tables = [];
  for (let i = 0; i < count; i += 1) {
    const flags = bytes[at.pos++];
    const index = flags & 0x3f;
    let tag;
    if (index === 63) {
      tag = String.fromCharCode(...bytes.subarray(at.pos, at.pos + 4));
      at.pos += 4;
    } else tag = KNOWN_TAGS[index];
    const version = flags >> 6;
    const origLength = readBase128(bytes, at);
    const transformed = tag === "glyf" || tag === "loca" ? version === 0 : tag === "hmtx" ? version === 1 : false;
    const length = transformed ? readBase128(bytes, at) : origLength;
    tables.push({ tag, length, origLength });
  }
  return { tables, dataStart: at.pos, compressedSize: view.getUint32(20) };
}
/** Tags of the tables in the file, in directory order. */
export function woff2Tables(bytes) {
  return readDirectory(bytes).tables.map((t) => t.tag);
}
function cmapTables(cmap) {
  const view = new DataView(cmap.buffer, cmap.byteOffset, cmap.byteLength);
  const records = [];
  for (let i = 0; i < view.getUint16(2); i += 1) {
    records.push({ platform: view.getUint16(4 + i * 8), encoding: view.getUint16(6 + i * 8), offset: view.getUint32(8 + i * 8) });
  }
  return { view, records };
}
function format4(view, at, out) {
  const segX2 = view.getUint16(at + 6);
  const ends = at + 14;
  const starts = ends + segX2 + 2;
  const deltas = starts + segX2;
  const rangeOffsets = deltas + segX2;
  for (let i = 0; i < segX2 / 2; i += 1) {
    const end = view.getUint16(ends + i * 2);
    const start = view.getUint16(starts + i * 2);
    const delta = view.getInt16(deltas + i * 2);
    const rangeOffset = view.getUint16(rangeOffsets + i * 2);
    for (let c = start; c <= end && c !== 0xffff; c += 1) {
      if (rangeOffset === 0) {
        if (((c + delta) & 0xffff) !== 0) out.add(c);
      } else {
        const glyph = view.getUint16(rangeOffsets + i * 2 + rangeOffset + (c - start) * 2);
        if (glyph !== 0) out.add(c);
      }
    }
  }
}
function format12(view, at, out) {
  const groups = view.getUint32(at + 12);
  for (let i = 0; i < groups; i += 1) {
    const start = view.getUint32(at + 16 + i * 12);
    const end = view.getUint32(at + 20 + i * 12);
    const glyph = view.getUint32(at + 24 + i * 12);
    for (let c = start; c <= end; c += 1) if (glyph + (c - start) !== 0) out.add(c);
  }
}
/** The code points that map to a real glyph. Reads format 4 and 12 subtables. */
export function cmapCodePoints(cmap) {
  const { view, records } = cmapTables(cmap);
  const out = new Set();
  for (const { offset } of records) {
    const format = view.getUint16(offset);
    if (format === 4) format4(view, offset, out);
    else if (format === 12) format12(view, offset, out);
  }
  return out;
}
/** The code points the WOFF2 font has a glyph for. */
export function woff2CodePoints(bytes) {
  const { tables, dataStart, compressedSize } = readDirectory(bytes);
  const data = brotliDecompressSync(bytes.subarray(dataStart, dataStart + compressedSize));
  let offset = 0;
  for (const table of tables) {
    if (table.tag === "cmap") return cmapCodePoints(data.subarray(offset, offset + table.length));
    offset += table.length;
  }
  throw new Error("WOFF2: no cmap table");
}
