// check-csp (ops-hardening 1.1, R1.1 to R1.4): checks the built web app's `_headers` and the inline
// code of its HTML. The Worker does not run for static files, so `_headers` is the only place
// their CSP can live; this check keeps it strict and in step with the build.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

// R1.1. Every directive here must list exactly these sources. Hashes are the only addition, and
// only in script-src and style-src, where each one must match inline code in the build.
export const REQUIRED_DIRECTIVES = Object.freeze({
  "default-src": ["'none'"],
  "script-src": ["'self'"],
  "style-src": ["'self'"],
  "img-src": ["'self'", "data:", "blob:"],
  "font-src": ["'self'"],
  "connect-src": ["'self'"],
  "media-src": ["'self'", "blob:"],
  "manifest-src": ["'self'"],
  "worker-src": ["'self'"],
  "base-uri": ["'none'"],
  "form-action": ["'self'"],
  "frame-ancestors": ["'none'"],
  "object-src": ["'none'"],
});
const ALLOWED_BARE_DIRECTIVES = new Set(["upgrade-insecure-requests"]);
const HASH_DIRECTIVES = new Set(["script-src", "style-src"]);
const HASH_TOKEN = /^'sha(256|384|512)-[A-Za-z0-9+/_=-]+'$/;
const PLAIN_TOKENS = new Set(["'self'", "'none'", "data:", "blob:"]);
// R1.2 (the CSP is checked separately).
const SIMPLE_HEADERS = Object.freeze({
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Opener-Policy": "same-origin",
});
const PERMISSIONS = Object.freeze(["microphone=(self)", "screen-wake-lock=(self)", "camera=()", "geolocation=()", "payment=()", "usb=()"]);
const HSTS_PREFIX = "max-age=31536000";
const JSON_SCRIPT_TYPES = /^(application\/(ld\+)?json)$/i;

/** The CSP source token for inline code: `'sha256-<base64>'`. */
export function hashOf(code) {
  return `'sha256-${createHash("sha256").update(code, "utf8").digest("base64")}'`;
}

/** Parses Cloudflare `_headers` text into `{ path, headers: Map(lowercase name -> value) }[]`. */
export function parseHeadersFile(source) {
  const blocks = [];
  for (const raw of source.split(/\r?\n/)) {
    if (raw.trim() === "" || raw.trim().startsWith("#")) continue;
    if (!/^\s/.test(raw)) {
      blocks.push({ path: raw.trim(), headers: new Map() });
      continue;
    }
    const block = blocks.at(-1);
    const at = raw.indexOf(":");
    if (block !== undefined && at > 0) block.headers.set(raw.slice(0, at).trim().toLowerCase(), raw.slice(at + 1).trim());
  }
  return blocks;
}

function parseCsp(value) {
  const directives = new Map();
  for (const part of value.split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) directives.set(name.toLowerCase(), sources);
  }
  return directives;
}

function checkSources(name, sources, errors) {
  for (const token of sources) {
    if (PLAIN_TOKENS.has(token) || HASH_TOKEN.test(token)) continue;
    errors.push(`CSP ${name}: source ${token} is not allowed (only 'self', 'none', data:, blob: and hashes)`);
  }
}

function checkDirectives(directives, errors) {
  for (const [name, wanted] of Object.entries(REQUIRED_DIRECTIVES)) {
    const have = directives.get(name);
    if (have === undefined) {
      errors.push(`CSP ${name} is missing`);
      continue;
    }
    checkSources(name, have, errors);
    const plain = HASH_DIRECTIVES.has(name) ? have.filter((s) => !HASH_TOKEN.test(s)) : have;
    if (plain.join(" ") !== wanted.join(" ")) errors.push(`CSP ${name} must be ${wanted.join(" ")} (found ${plain.join(" ") || "nothing"})`);
  }
  for (const [name, sources] of directives) {
    if (name in REQUIRED_DIRECTIVES) continue;
    if (!ALLOWED_BARE_DIRECTIVES.has(name) || sources.length > 0) errors.push(`CSP ${name} is not one of the directives this app allows`);
  }
}

function checkOtherHeaders(headers, errors) {
  for (const [name, wanted] of Object.entries(SIMPLE_HEADERS)) {
    if (headers.get(name.toLowerCase()) !== wanted) errors.push(`${name}: ${wanted} is required on /*`);
  }
  if (!(headers.get("strict-transport-security") ?? "").startsWith(HSTS_PREFIX)) errors.push(`Strict-Transport-Security must start with ${HSTS_PREFIX} on /*`);
  const have = new Set((headers.get("permissions-policy") ?? "").split(",").map((s) => s.trim()).filter(Boolean));
  const wanted = new Set(PERMISSIONS);
  const same = have.size === wanted.size && [...wanted].every((p) => have.has(p));
  if (!same) errors.push(`Permissions-Policy must be exactly ${PERMISSIONS.join(", ")} on /*`);
}

function walkHtml(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walkHtml(full));
    else if (name.endsWith(".html")) out.push(full);
  }
  return out;
}

/** Inline scripts and styles, and markup that a strict CSP blocks, in one HTML document. */
export function scanHtml(source) {
  const page = source.replace(/<!--[\s\S]*?-->/g, "");
  const scripts = [];
  const styles = [];
  const blanked = page
    .replace(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi, (_all, attrs, body) => {
      const type = /\stype\s*=\s*["']?([^\s"'>]+)/i.exec(attrs)?.[1] ?? "";
      if (!/\ssrc\s*=/i.test(attrs) && !JSON_SCRIPT_TYPES.test(type)) scripts.push(body);
      return "<script></script>";
    })
    .replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, (_all, body) => {
      styles.push(body);
      return "<style></style>";
    });
  return {
    scripts,
    styles,
    eventHandlers: /<[a-z][^>]*\son[a-z]+\s*=/i.test(blanked),
    styleAttributes: /<[a-z][^>]*\sstyle\s*=/i.test(blanked),
    javascriptUrls: /\s(?:href|src|action)\s*=\s*["']?\s*javascript:/i.test(blanked),
  };
}

function checkHtml(dist, directives, errors) {
  const used = { "script-src": new Set(), "style-src": new Set() };
  for (const file of walkHtml(dist)) {
    const name = relative(dist, file);
    const page = scanHtml(readFileSync(file, "utf8"));
    const pairs = [["script-src", "<script>", page.scripts], ["style-src", "<style>", page.styles]];
    for (const [directive, tag, bodies] of pairs) {
      const allowed = new Set(directives.get(directive) ?? []);
      for (const body of bodies) {
        const hash = hashOf(body);
        used[directive].add(hash);
        if (!allowed.has(hash)) errors.push(`${name}: inline ${tag} has no hash in ${directive}; add ${hash}`);
      }
    }
    if (page.eventHandlers) errors.push(`${name}: inline event handler attribute (blocked by the CSP)`);
    if (page.styleAttributes) errors.push(`${name}: inline style attribute (blocked by the CSP)`);
    if (page.javascriptUrls) errors.push(`${name}: javascript: URL (blocked by the CSP)`);
  }
  for (const directive of HASH_DIRECTIVES) {
    for (const token of directives.get(directive) ?? []) {
      if (HASH_TOKEN.test(token) && !used[directive].has(token)) errors.push(`${directive} lists ${token} but no inline script or style in the build has that hash`);
    }
  }
}

/** Checks a built web app folder. Returns `{ errors }`; an empty list means it passes. */
export function checkCsp(dist) {
  const errors = [];
  if (!existsSync(dist) || !statSync(dist).isDirectory()) return { errors: [`${dist} is not a build folder (run pnpm build first)`] };
  const file = join(dist, "_headers");
  if (!existsSync(file)) return { errors: ["_headers is missing from the build (expected apps/web/public/_headers)"] };
  const block = parseHeadersFile(readFileSync(file, "utf8")).find((b) => b.path === "/*");
  const csp = block?.headers.get("content-security-policy");
  if (csp === undefined) return { errors: ["_headers has no Content-Security-Policy under /*"] };
  const directives = parseCsp(csp);
  checkDirectives(directives, errors);
  checkOtherHeaders(block.headers, errors);
  checkHtml(dist, directives, errors);
  return { errors };
}
