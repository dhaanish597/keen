// check-tokens (calm-accessibility 1.1, R2.2): components use semantic tokens, never a colour
// literal. Scans apps/web/src for hex, rgb(), rgba(), hsl(), hsla() and oklch() outside index.css.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
// The P50 table is the one place hex values are data: it mirrors index.css and a test keeps them equal.
const EXEMPT = new Set(["apps/web/src/theme/pairs.ts"]);
const SOURCE = /\.(ts|tsx|css)$/;
const TEST_FILE = /(\.test\.|\.spec\.)/;
// A hex colour is 3, 4, 6 or 8 digits and ends the token; "#t=abc" and "#root" are not colours.
const HEX = /(?<![\w&/])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![\w-])/g;
const FUNCTION = /\b(?:rgba?|hsla?|oklch)\(/g;
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (SOURCE.test(name) && !TEST_FILE.test(name) && name !== "index.css") out.push(full);
  }
  return out;
}
/** Blanks comments, keeping line breaks, so a colour named in a comment is not a finding. */
function withoutComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|\s)\/\/[^\n]*/g, (m, lead) => lead + " ".repeat(m.length - lead.length));
}
export function checkTokens(root) {
  const src = join(root, "apps/web/src");
  const errors = [];
  let files;
  try {
    files = walk(src);
  } catch {
    return { errors: [`apps/web/src: folder is missing under ${root}`] };
  }
  for (const file of files) {
    if (EXEMPT.has(relative(root, file))) continue;
    const lines = withoutComments(readFileSync(file, "utf8")).split("\n");
    lines.forEach((line, index) => {
      for (const found of [...line.matchAll(HEX), ...line.matchAll(FUNCTION)]) {
        const where = `${relative(root, file)}:${index + 1}`;
        errors.push(`${where}: colour literal ${found[0]} (use a semantic token from index.css)`);
      }
    });
  }
  return { errors };
}
