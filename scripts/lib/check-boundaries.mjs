// check-boundaries (ops-hardening 4.1, R6.2, R7.4). A heuristic over apps/*/src that flags
//   - boundary reads (`JSON.parse`, a zero-argument `.json()`, `req.query`, `req.param`,
//     `req.header`, `getItem`, and `.data` of a message event) whose value does not reach
//     `.parse` or `.safeParse` in the same function, directly or through one local variable;
//   - any `console.*` in apps/worker/src outside log.ts (all Worker logging goes through log()).
// A finding is silenced only by an entry with a reason in scripts/boundaries-allow.json.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { parseSync } from "oxc-parser";

const FUNCTIONS = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);
const PARSE_FUNCTION = /^(safe)?[Pp]arse/; // a local helper named parseX(...) counts as a parse
const PASS_THROUGH = new Set(["ConditionalExpression", "LogicalExpression", "AwaitExpression", "TSAsExpression", "TSTypeAssertion", "TSNonNullExpression", "ParenthesizedExpression", "ChainExpression", "TSSatisfiesExpression"]);
const PARSERS = new Set(["parse", "safeParse", "parseAsync", "safeParseAsync"]);
const REQUEST_READS = new Set(["query", "queries", "param", "header"]);
const EVENT_NAMES = new Set(["event", "ev", "e", "evt", "message", "msg"]);
const SKIP_FILE = /(\.test\.|\.spec\.|\.d\.ts$|\.generated\.)/;
const CODE_FILE = /\.(ts|tsx)$/;

const nameOf = (node) => (node?.type === "Identifier" ? node.name : node?.type === "Literal" ? String(node.value) : null);
const calleeOf = (node) => (node.type === "CallExpression" && node.callee.type === "MemberExpression" ? node.callee : null);

function sourceKind(node) {
  if (node.type === "MemberExpression" && !node.computed && nameOf(node.property) === "data" && EVENT_NAMES.has(nameOf(node.object))) return "message data";
  const callee = calleeOf(node);
  if (callee === null || callee.computed) return null;
  const prop = nameOf(callee.property);
  const object = nameOf(callee.object);
  if (prop === "parse" && object === "JSON") return "JSON.parse";
  if (prop === "json" && node.arguments.length === 0) return ".json()";
  if (prop === "getItem") return "getItem";
  const req = object === "req" || (callee.object.type === "MemberExpression" && nameOf(callee.object.property) === "req");
  return req && REQUEST_READS.has(prop) ? `req.${prop === "queries" ? "query" : prop}` : null;
}

function indexTree(root) {
  const parents = new WeakMap();
  const nodes = [];
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    nodes.push(node);
    for (const [key, value] of Object.entries(node)) {
      if (key === "parent" || value === null || typeof value !== "object") continue;
      for (const child of Array.isArray(value) ? value : [value]) {
        if (child !== null && typeof child === "object" && typeof child.type === "string") {
          parents.set(child, node);
          stack.push(child);
        }
      }
    }
  }
  return { parents, nodes };
}

function functionName(fn, parents) {
  if (fn.id?.name) return fn.id.name;
  const parent = parents.get(fn);
  if (parent?.type === "VariableDeclarator") return nameOf(parent.id);
  if (parent?.type === "MethodDefinition" || parent?.type === "Property" || parent?.type === "PropertyDefinition") return nameOf(parent.key);
  return null;
}

/** The nearest enclosing function and the name of the nearest named one (or "(module)"). */
function scopeOf(node, parents) {
  let fn = null;
  let name = "(module)";
  for (let up = parents.get(node); up !== undefined; up = parents.get(up)) {
    if (!FUNCTIONS.has(up.type)) continue;
    fn ??= up;
    const named = functionName(up, parents);
    if (named) { name = named; break; }
  }
  return { fn, name };
}

function resultNames(node, parents) {
  const names = new Set();
  let current = node;
  for (;;) {
    const parent = parents.get(current);
    if (parent === undefined) break;
    const grand = parents.get(parent);
    if (PASS_THROUGH.has(parent.type)) current = parent;
    else if (parent.type === "MemberExpression" && parent.object === current && grand?.type === "CallExpression" && grand.callee === parent && ["catch", "then"].includes(nameOf(parent.property))) current = grand;
    else break;
  }
  const parent = parents.get(current);
  if (parent?.type === "VariableDeclarator" && parent.init === current && parent.id.type === "Identifier") names.add(parent.id.name);
  if (parent?.type === "AssignmentExpression" && parent.right === current && parent.left.type === "Identifier") names.add(parent.left.name);
  return names;
}

function contains(root, target, names) {
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === target || (node.type === "Identifier" && names.has(node.name))) return true;
    for (const [key, value] of Object.entries(node)) {
      if (key === "parent" || value === null || typeof value !== "object") continue;
      for (const child of Array.isArray(value) ? value : [value]) if (child && typeof child.type === "string") stack.push(child);
    }
  }
  return false;
}

function reachesParse(source, scope, tree) {
  const names = resultNames(source, tree.parents);
  const inScope = scope.fn === null ? tree.nodes : tree.nodes.filter((n) => within(n, scope.fn, tree.parents));
  return inScope.some((n) => {
    if (n.type !== "CallExpression") return false;
    const callee = calleeOf(n);
    const parses = callee !== null ? PARSERS.has(nameOf(callee.property)) : PARSE_FUNCTION.test(nameOf(n.callee) ?? "");
    return parses && n.arguments.some((arg) => contains(arg, source, names));
  });
}

function within(node, ancestor, parents) {
  for (let up = node; up !== undefined; up = parents.get(up)) if (up === ancestor) return true;
  return false;
}

function lineOf(text, offset) {
  let line = 1;
  for (let i = 0; i < offset; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

function scanFile(file, text) {
  const { program, errors } = parseSync(file, text);
  if (errors.length > 0) return { parseError: `${file}: could not parse (${errors[0].message})`, findings: [] };
  const tree = indexTree(program);
  const checkConsole = file.startsWith(`apps/worker/src/`) && !file.endsWith("/log.ts");
  const findings = [];
  for (const node of tree.nodes) {
    const scope = scopeOf(node, tree.parents);
    const base = { file, line: lineOf(text, node.start), function: scope.name };
    if (checkConsole && node.type === "MemberExpression" && nameOf(node.object) === "console") {
      findings.push({ ...base, rule: "console", what: `console.${nameOf(node.property)}` });
      continue;
    }
    const kind = sourceKind(node);
    if (kind !== null && !reachesParse(node, scope, tree)) findings.push({ ...base, rule: "boundary", what: kind });
  }
  return { findings };
}

function sourceFiles(root) {
  const out = [];
  const apps = join(root, "apps");
  for (const app of safeList(apps)) walk(join(apps, app, "src"), out);
  return out.filter((f) => CODE_FILE.test(f) && !SKIP_FILE.test(f)).sort();
}
const safeList = (dir) => { try { return readdirSync(dir); } catch { return []; } };
function walk(dir, out) {
  for (const name of safeList(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { if (name !== "node_modules") walk(full, out); } else out.push(full);
  }
}

/** `allow`: [{ file, function, rule, reason }]. Returns { findings, errors, allowed, stale }. */
export function checkBoundaries(root, allow = []) {
  const errors = [];
  const all = [];
  for (const path of sourceFiles(root)) {
    const file = relative(root, path).split(sep).join("/");
    const result = scanFile(file, readFileSync(path, "utf8"));
    if (result.parseError) errors.push(result.parseError);
    all.push(...result.findings);
  }
  for (const entry of allow) {
    if (typeof entry.reason !== "string" || entry.reason.trim().length < 5) errors.push(`allowlist entry ${entry.file} ${entry.function} ${entry.rule} needs a reason`);
  }
  const used = new Set();
  const findings = all.filter((f) => {
    const hit = allow.findIndex((a) => a.file === f.file && a.function === f.function && a.rule === f.rule && typeof a.reason === "string" && a.reason.trim().length >= 5);
    if (hit >= 0) used.add(hit);
    return hit < 0;
  });
  for (const f of findings) errors.push(`${f.file}:${f.line} ${f.function}: ${f.rule === "console" ? `${f.what} (use log() from apps/worker/src/log.ts)` : `${f.what} is not passed to a zod parse in the same function`}`);
  const stale = allow.filter((_a, i) => !used.has(i));
  return { findings, errors, allowed: used.size, stale };
}
