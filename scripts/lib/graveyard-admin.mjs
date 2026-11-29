// The owner's Graveyard CLI (replay-graveyard 7.3, R9.3). Pure over injected `fetch`, `readSecret` and
// output, so tests need no network and no Keychain. The token goes only in an Authorization header:
// it is never printed, never put in a URL and never part of an error message. The base URL must be
// https (or localhost), so the token cannot be sent in clear text to another host.
import { z } from "zod";

export const DEFAULT_URL = "https://keen.keen-operator.workers.dev";
export const SECRET_NAME = "GRAVEYARD_ADMIN_TOKEN";
const TIMEOUT_MS = 10_000;
const ID = /^[A-Za-z0-9_-]{12}$/;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
export const USAGE = [
  "Usage: pnpm graveyard <command> [--url <base>]",
  "  list                 show the tombstones waiting for review",
  "  approve <id>         publish one tombstone on /graveyard",
  "  reject <id>          delete one tombstone",
  `  --url <base>         default ${DEFAULT_URL}; use http://localhost:8787 for pnpm dev`,
].join("\n");

const Word = z.string().regex(/^[A-Za-z0-9_.-]{1,60}$/);
const RowSchema = z.object({
  id: z.string().regex(ID), family: Word, maxStage: z.int(), trail: z.array(z.int()), explanation: z.array(Word),
  lang: Word, day: Word, source: Word,
}).loose();
const ListSchema = z.object({ tombstones: z.array(RowSchema) }).loose();

/** `{ command, id, base }` or `{ error }`. */
export function parseArgs(args) {
  const rest = [];
  let base = DEFAULT_URL;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--url") {
      const value = args[i + 1];
      if (value === undefined) return { error: "--url needs a value" };
      base = value;
      i += 1;
    } else rest.push(args[i]);
  }
  const [command, id, ...extra] = rest;
  if (!["list", "approve", "reject"].includes(command) || extra.length > 0) return { error: "Unknown command or extra arguments." };
  if (command === "list" ? id !== undefined : !ID.test(id ?? "")) return { error: command === "list" ? "list takes no id." : `${command} needs a 12-character id.` };
  const checked = checkBase(base);
  return checked.error === undefined ? { command, id, base: checked.base } : checked;
}

function checkBase(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return { error: "--url is not a URL." };
  }
  const secure = url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname));
  if (!secure) return { error: "--url must be https, or http on localhost, so the token is never sent in clear text." };
  if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "" || url.pathname !== "/") {
    return { error: "--url must be a plain origin, with no credentials, path, query or fragment." };
  }
  return { base: url.origin };
}

const CALM = {
  401: "The server refused the token. Check keen.GRAVEYARD_ADMIN_TOKEN and run pnpm secrets:push.",
  503: "The server has no admin token yet. Run pnpm secrets:push, then pnpm deploy.",
  404: "No tombstone with that id is waiting for review.",
  429: "Too many admin calls this hour. Please wait and try again.",
};

async function call({ base, path, method, token, fetch }) {
  try {
    const res = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = await res.json().catch(() => null);
    return { status: res.status, body };
  } catch {
    return { status: 0, body: null };
  }
}

const rowLine = (r) => `${r.id}  ${r.family}  stage ${r.maxStage}  ${r.trail.join(">")}  ${r.lang}  ${r.source}  ${r.day}  [${r.explanation.join(", ")}]`;

function report(result, err) {
  if (result.status === 0) err("Could not reach the server. Check your connection or --url.");
  else err(CALM[result.status] ?? "The server went wrong. Please try again.");
  return 1;
}

async function list(ctx, out, err) {
  const result = await call({ ...ctx, path: "/api/graveyard/pending", method: "GET" });
  if (result.status !== 200) return report(result, err);
  const parsed = ListSchema.safeParse(result.body);
  if (!parsed.success) {
    err("The server sent an answer this tool does not understand.");
    return 1;
  }
  if (parsed.data.tombstones.length === 0) out("No pending tombstones.");
  for (const row of parsed.data.tombstones) out(rowLine(row));
  return 0;
}

async function moderate(ctx, action, id, out, err) {
  const result = await call({ ...ctx, path: `/api/graveyard/${id}/${action}`, method: "POST" });
  if (result.status !== 200) return report(result, err);
  out(`${action === "approve" ? "Approved" : "Rejected"} ${id}.`);
  return 0;
}

/**
 * @param {{ args: string[], fetch: typeof fetch, readSecret: (name: string) => string | null | undefined,
 *   out: (line: string) => void, err: (line: string) => void }} io
 * @returns {Promise<number>} 0 done, 1 failed, 2 usage
 */
export async function runGraveyardAdmin({ args, fetch, readSecret, out, err }) {
  const parsed = parseArgs(args);
  if (parsed.error !== undefined) {
    if (args.length > 0 && !args.includes("--help")) err(parsed.error);
    err(USAGE);
    return 2;
  }
  const token = readSecret(SECRET_NAME);
  if (typeof token !== "string" || token === "") {
    err(`Missing Keychain entry keen.${SECRET_NAME}. Create it, then run pnpm secrets:sync and pnpm secrets:push.`);
    return 1;
  }
  const ctx = { base: parsed.base, token, fetch };
  return parsed.command === "list" ? list(ctx, out, err) : moderate(ctx, parsed.command, parsed.id, out, err);
}
