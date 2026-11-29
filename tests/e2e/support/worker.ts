// One local Worker (`wrangler dev` on :8787, local D1 and Durable Objects) shared by every spec file
// that needs the real room. Playwright runs files in parallel worker processes, so the Worker cannot
// belong to the file that started it: each process registers as a user, one process starts it, and
// the last user to leave stops it. State lives in the OS temp folder.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
export const WORKER = "http://127.0.0.1:8787";
const STATE = join(tmpdir(), "keen-e2e-worker");
const USERS = join(STATE, "users");
const LOCK = join(STATE, "starting");
const PID_FILE = join(STATE, "worker.pid");
const START_TIMEOUT_S = 90;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
async function healthy(): Promise<boolean> {
  try {
    return (await fetch(`${WORKER}/api/health`, { signal: AbortSignal.timeout(1500) })).ok;
  } catch {
    return false;
  }
}
async function waitHealthy(): Promise<void> {
  for (let i = 0; i < START_TIMEOUT_S; i += 1) {
    if (await healthy()) return;
    await sleep(1000);
  }
  throw new Error("the local Worker did not start on :8787");
}
function takeLock(): boolean {
  try {
    mkdirSync(LOCK);
    return true;
  } catch {
    // A lock older than the start timeout belongs to a process that died while starting.
    if (Date.now() - statSync(LOCK).mtimeMs > START_TIMEOUT_S * 1000) rmSync(LOCK, { recursive: true, force: true });
    return false;
  }
}
function startWorker(): void {
  const child = spawn(resolve(ROOT, "apps/worker/node_modules/.bin/wrangler"), ["dev", "--port", "8787", "--ip", "127.0.0.1"], {
    cwd: resolve(ROOT, "apps/worker"), stdio: "ignore", detached: false,
  });
  child.unref();
  if (child.pid !== undefined) writeFileSync(PID_FILE, String(child.pid));
}
/** Registers this process as a user, then uses the Worker on :8787 or starts one and waits for it. */
export async function ensureWorker(): Promise<void> {
  mkdirSync(USERS, { recursive: true });
  // No one else is using a Worker, so a recorded pid is left over from a crashed run: forget it.
  if (liveUsers() === 0) rmSync(PID_FILE, { force: true });
  writeFileSync(join(USERS, String(process.pid)), "");
  if (await healthy()) return;
  if (takeLock()) {
    try {
      if (!(await healthy())) startWorker();
      await waitHealthy();
    } finally {
      rmSync(LOCK, { recursive: true, force: true });
    }
    return;
  }
  await waitHealthy();
}
function liveUsers(): number {
  if (!existsSync(USERS)) return 0;
  let count = 0;
  for (const name of readdirSync(USERS)) {
    const pid = Number(name);
    if (alive(pid)) count += 1;
    else rmSync(join(USERS, name), { force: true });
  }
  return count;
}
/** Leaves; the last user out stops the Worker, whichever process started it. */
export function stopWorker(): void {
  rmSync(join(USERS, String(process.pid)), { force: true });
  if (liveUsers() > 0 || !existsSync(PID_FILE)) return;
  const pid = Number(readFileSync(PID_FILE, "utf8"));
  rmSync(PID_FILE, { force: true });
  if (Number.isInteger(pid) && pid > 0 && alive(pid)) process.kill(pid);
}
