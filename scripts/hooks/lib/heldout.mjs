// Detection helpers for heldout-guard. The test is deliberately conservative: a shell
// command that names the heldout folder AND looks like it changes files is blocked.
// Reading (cat, grep, wc, ls, git diff/log/status) and git add/commit are allowed.
import { posix } from "node:path";

// `data/heldout`, `data/{train,dev,heldout}`, or the word `heldout` on its own
// (a bare folder name after `cd`). Names such as heldout.json or heldout-runs.json
// are different files and do not match.
const HELDOUT_DIR = /(^|\/)data\/(\{[^}]*)?heldout(?![\w.-])/i;
const HELDOUT_WORD = /(?<![\w.-])heldout(?![\w.-])/i;

const FILE_VERBS = [
  "rm", "rmdir", "mv", "cp", "tee", "touch", "truncate", "dd", "ln", "chmod", "chown",
  "chflags", "rsync", "install", "unlink", "shred", "mkdir", "patch", "tar", "unzip",
  "curl", "wget",
];
const VERB = new RegExp(`(?<![\\w.-])(${FILE_VERBS.join("|")})(?![\\w.-])`);
const IN_PLACE = /(?<![\w.-])(sed|perl|ruby)\s+(-\w*i\b|--in-place)/;
const FIND_WRITE = /(?<![\w.-])find\b[^\n]*\s-(delete|exec|execdir|fprint)\b/;
const GIT_WRITE =
  /(?<![\w.-])git\s+(-\S+\s+)*(checkout|restore|rm|clean|mv|stash|apply|reset|revert|am|merge|rebase|pull|cherry-pick|switch)\b/;
const API_WRITE =
  /writeFile|appendFile|createWriteStream|unlink|rmSync|rmdir|renameSync|copyFile|truncate|write_text|write_bytes|shutil|os\.remove|open\([^)]*['"][wax+]/;

function stripSafeRedirects(command) {
  return command.replace(/\d?>&\d|&>\s*\/dev\/null|\d?>>?\s*\/dev\/null/g, " ");
}

/** Redirect targets such as `a.jsonl` in `echo x >> a.jsonl`, without /dev/null and fd copies. */
function redirectTargets(command) {
  const found = stripSafeRedirects(command).matchAll(/(?:^|[\s\d;&|(])>>?\|?\s*(\S+)/g);
  return [...found].map((match) => match[1]);
}

// A heredoc body is data, unless the command that owns it runs it as code.
const HEREDOC = /^([^\n]*?<<-?\s*(['"]?)(\w+)\2[^\n]*)\n[\s\S]*?\n[ \t]*\3[ \t]*(?=\n|$)/gm;
const RUNS_CODE =
  /(?<![\w.-])(sh|bash|zsh|dash|ksh|python3?|node|deno|bun|perl|ruby|php|osascript|source|eval)(?![\w.-])/;
const CD_INTO_HELDOUT = /(?<![\w.-])(cd|pushd)\s+\S*heldout/i;

export function withoutDataHeredocs(command) {
  return command.replace(HEREDOC, (whole, head) => (RUNS_CODE.test(head) ? whole : head));
}

function redirectHitsHeldout(command, cwdInside) {
  const targets = redirectTargets(command);
  if (targets.some(mentionsHeldout)) return true;
  return targets.length > 0 && (cwdInside || CD_INTO_HELDOUT.test(command));
}

export function looksMutating(command, cwdInside = false) {
  return (
    redirectHitsHeldout(command, cwdInside) ||
    VERB.test(command) ||
    IN_PLACE.test(command) ||
    FIND_WRITE.test(command) ||
    GIT_WRITE.test(command) ||
    API_WRITE.test(command)
  );
}

function normalised(path) {
  return posix.normalize(path.replaceAll("\\", "/"));
}

export function isHeldoutPath(path) {
  return HELDOUT_DIR.test(normalised(path));
}

export function mentionsHeldout(text) {
  return HELDOUT_DIR.test(text.replaceAll("\\", "/")) || HELDOUT_WORD.test(text);
}

const PATH_KEY = /path|file|dir|target|dest|uri/i;
const COMMAND_KEYS = ["command", "cmd", "script"];

/** Values under keys such as `path` or `file_path`, at any depth. */
export function pathValues(value, out = []) {
  if (Array.isArray(value)) value.forEach((item) => pathValues(item, out));
  else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === "string" && PATH_KEY.test(key)) out.push(item);
      else pathValues(item, out);
    }
  }
  return out;
}

export function shellCommand(toolInput) {
  const key = COMMAND_KEYS.find((name) => typeof toolInput?.[name] === "string");
  return key === undefined ? undefined : toolInput[key];
}

/** Why a tool call is blocked, or `undefined` when it may run. */
export function heldoutViolation(toolInput) {
  if (toolInput === null || typeof toolInput !== "object") return undefined;
  const command = shellCommand(toolInput);
  if (command === undefined) {
    return pathValues(toolInput).some(isHeldoutPath) ? "a write to a heldout file" : undefined;
  }
  const cwdInside = typeof toolInput.cwd === "string" && isHeldoutPath(toolInput.cwd);
  const code = withoutDataHeredocs(command);
  if (!cwdInside && !mentionsHeldout(code)) return undefined;
  return looksMutating(code, cwdInside) ? "a shell command that changes files under heldout" : undefined;
}
