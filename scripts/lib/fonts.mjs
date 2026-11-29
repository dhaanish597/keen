// The seven self-hosted OFL font families (calm-accessibility 3, R10). One table drives the subset
// script, the check, SOURCES.md and the @font-face rules that check-fonts compares with index.css.
// Sources are the official google/fonts repository at a pinned commit; the hash is checked before
// anything is written. Source files stay out of git (private/fonts-src/, downloaded on demand).
export const SOURCE_REPO = "https://github.com/google/fonts";
export const SOURCE_COMMIT = "5026800714d07231937d92eb4cceabf06e05d74e";
export const RAW_BASE = `https://raw.githubusercontent.com/google/fonts/${SOURCE_COMMIT}`;
export const TOOLS = Object.freeze({ fonttools: "4.69.1", brotli: "1.2.1" });
/** D52: up to 400 KB of WOFF2 in total after subsetting. */
export const FONT_BUDGET_BYTES = 400_000;
export const SOURCE_DIR = "private/fonts-src";
export const OUTPUT_DIR = "apps/web/public/fonts";
const LATIN = "U+0020-007E,U+00A0-00FF,U+2010-2027,U+2030-203A,U+20B9,U+2212";
const DEVANAGARI = "U+0900-097F,U+200C-200D,U+25CC,U+20B9";
const TAMIL = "U+0B82-0BFA,U+200C-200D,U+25CC,U+20B9";
/**
 * `script` is the script the font is the body font for (P55). `weight` is the CSS font-weight range
 * of the face. `pin` limits a variable font's axes before subsetting (fonttools varLib.instancer).
 */
export const FONTS = Object.freeze([
  {
    id: "atkinsonnext", family: "Atkinson Hyperlegible Next", dir: "atkinson-hyperlegible-next", file: "AtkinsonHyperlegibleNext.woff2",
    upstream: "ofl/atkinsonhyperlegiblenext/AtkinsonHyperlegibleNext[wght].ttf", licence: "ofl/atkinsonhyperlegiblenext/OFL.txt",
    version: "2.001", sha256: "5a455d1cfa099b601ab70751bb9673e8fe1854dc4500c80e1a220d0d75e31745",
    licenceSha256: "aca6a428580965d2297d1b718042dd427c2a9443ece3b0d02d758e161e0c4030",
    use: "body and UI", script: "latin", unicodeRange: LATIN, weight: "400 700", pin: ["wght=400:700"],
  },
  {
    id: "atkinsonmono", family: "Atkinson Hyperlegible Mono", dir: "atkinson-hyperlegible-mono", file: "AtkinsonHyperlegibleMono.woff2",
    upstream: "ofl/atkinsonhyperlegiblemono/AtkinsonHyperlegibleMono[wght].ttf", licence: "ofl/atkinsonhyperlegiblemono/OFL.txt",
    version: "2.001", sha256: "5ce8b1698d1ded7dff2178c1a3ad159470085a58ea239e8b2cb88f4fb4a6f646",
    licenceSha256: "1ebb31cf7393164f20d10c1d48406cddb5314feff8465531cf1e4ba37e9dd740",
    use: "times and IDs", script: null, unicodeRange: "U+0020-007E,U+20B9", weight: "400 700", pin: ["wght=400:700"],
  },
  {
    id: "imfellenglishsc", family: "IM Fell English SC", dir: "im-fell-english-sc", file: "IMFellEnglishSC.woff2",
    upstream: "ofl/imfellenglishsc/IMFeENsc28P.ttf", licence: "ofl/imfellenglishsc/OFL.txt",
    version: "3.00", sha256: "102324fb5434bb5da7963533426b0ad44c85bbc9e7755067535c9d11464a176b",
    licenceSha256: "2a3ca501fc4d5efcad9798531e3e06962b1e20c60e464f6cbd6c17630112c773",
    use: "wordmark and Latin ceremonial titles of 28 px and up", script: null, unicodeRange: "U+0020-007E", weight: "400", pin: null,
  },
  {
    id: "tirodevanagarihindi", family: "Tiro Devanagari Hindi", dir: "tiro-devanagari-hindi", file: "TiroDevanagariHindi.woff2",
    upstream: "ofl/tirodevanagarihindi/TiroDevanagariHindi-Regular.ttf", licence: "ofl/tirodevanagarihindi/OFL.txt",
    version: "1.52", sha256: "d2abcb4d352f0bfab91632df5d9c8173882073c182e662fa731a5a738e6681d7",
    licenceSha256: "2ed6051706542c5d6d96480318152b17900bb6d4dbadb11d7d5d6464d8b3e0dd",
    use: "Hindi headings", script: null, unicodeRange: DEVANAGARI, weight: "400", pin: null,
  },
  {
    id: "notosansdevanagari", family: "Noto Sans Devanagari", dir: "noto-sans-devanagari", file: "NotoSansDevanagari.woff2",
    upstream: "ofl/notosansdevanagari/NotoSansDevanagari[wdth,wght].ttf", licence: "ofl/notosansdevanagari/OFL.txt",
    version: "2.007", sha256: "14ec4af41f27482216d1c2229f417ff9b1425e1babb014e57d1d40d03229853e",
    licenceSha256: "a216f6f8d85c7228093e0ee5e258d9d377e6671f68acb4db1930b29583d0f331",
    use: "Hindi body", script: "devanagari", unicodeRange: DEVANAGARI, weight: "400 700", pin: ["wdth=100", "wght=400:700"],
  },
  {
    id: "tirotamil", family: "Tiro Tamil", dir: "tiro-tamil", file: "TiroTamil.woff2",
    upstream: "ofl/tirotamil/TiroTamil-Regular.ttf", licence: "ofl/tirotamil/OFL.txt",
    version: "1.52", sha256: "f4ad26a93893a45fcb44bf117940d462c5aef1887543e9b8bf150767e597a76f",
    licenceSha256: "2ed6051706542c5d6d96480318152b17900bb6d4dbadb11d7d5d6464d8b3e0dd",
    use: "Tamil headings", script: null, unicodeRange: TAMIL, weight: "400", pin: null,
  },
  {
    id: "notosanstamil", family: "Noto Sans Tamil", dir: "noto-sans-tamil", file: "NotoSansTamil.woff2",
    upstream: "ofl/notosanstamil/NotoSansTamil[wdth,wght].ttf", licence: "ofl/notosanstamil/OFL.txt",
    version: "2.004", sha256: "aa3a9b321f4b0bb2c40203ffbde9af89713227866e0e13f76e5b9eeea727cf88",
    licenceSha256: "f8ff8ce7d0a81bf8d5e121c635ef027250c531f2fd37d5988b8dd6e45f19d7f1",
    use: "Tamil body", script: "tamil", unicodeRange: TAMIL, weight: "400 700", pin: ["wdth=100", "wght=400:700"],
  },
]);
/** `U+0020-007E,U+20B9` to `[[0x20, 0x7e], [0x20b9, 0x20b9]]`. */
export function parseRanges(text) {
  return text.split(",").map((part) => {
    const match = /^U\+([0-9A-Fa-f]+)(?:-([0-9A-Fa-f]+))?$/.exec(part.trim());
    if (match === null) throw new Error(`Not a unicode range: ${part}`);
    const lo = parseInt(match[1], 16);
    return [lo, match[2] === undefined ? lo : parseInt(match[2], 16)];
  });
}
export const inRanges = (ranges, codePoint) => ranges.some(([lo, hi]) => codePoint >= lo && codePoint <= hi);
/** The script a character is set in: Devanagari and Tamil by block, everything else Latin. */
export function scriptOf(codePoint) {
  if (codePoint >= 0x0900 && codePoint <= 0x097f) return "devanagari";
  if (codePoint >= 0x0b80 && codePoint <= 0x0bff) return "tamil";
  return "latin";
}
export const sourceUrl = (path) => `${RAW_BASE}/${path.split("/").map((p) => encodeURIComponent(p)).join("/")}`;
