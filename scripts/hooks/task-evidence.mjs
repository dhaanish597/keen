#!/usr/bin/env node
// PostTaskExec hook. Appends one evidence entry per completed spec task to
// docs/KIRO_LOG.md: time, task and spec (when the event carries them), and
// the files changed. The task event schema is not documented, so the first
// few raw events are also saved under node_modules/.cache (ignored by git).
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { readEvent } from "./lib/event.mjs";

const LOG = "docs/KIRO_LOG.md";
const SAMPLE_DIR = "node_modules/.cache/keen-hook-samples";
const MAX_SAMPLES = 5;
const MAX_FILES = 15;

const pick = (obj, keys) => keys.map((k) => obj?.[k]).find((v) => typeof v === "string" && v.length > 0);

function changedFiles() {
  try {
    const out = execFileSync("git", ["status", "--porcelain"], { encoding: "utf8" });
    return out.split("\n").filter(Boolean).map((line) => line.slice(3));
  } catch {
    return [];
  }
}

function saveSample(event) {
  mkdirSync(SAMPLE_DIR, { recursive: true });
  if (readdirSync(SAMPLE_DIR).length >= MAX_SAMPLES) return;
  writeFileSync(`${SAMPLE_DIR}/post-task-${Date.now()}.json`, JSON.stringify(event, null, 2));
}

function entry(event) {
  const task = event.task ?? {};
  const taskId = pick(event, ["task_id", "taskId"]) ?? pick(task, ["id", "taskId"]) ?? "unknown task";
  const spec = pick(event, ["spec", "spec_name", "specName"]) ?? pick(task, ["spec", "specName"]) ?? "unknown spec";
  const title = pick(event, ["task_title", "taskTitle"]) ?? pick(task, ["title", "name", "description"]);
  const files = changedFiles();
  const shown = files.slice(0, MAX_FILES).map((f) => `  - \`${f}\``);
  if (files.length > MAX_FILES) shown.push(`  - …and ${files.length - MAX_FILES} more`);
  return [
    `\n### ${new Date().toISOString()} · task ${taskId} · ${spec}`,
    title ? `- Task: ${title}` : null,
    `- Files changed (${files.length}):`,
    ...shown,
  ].filter((line) => line !== null).join("\n");
}

try {
  const event = readEvent() ?? {};
  saveSample(event);
  if (!existsSync(LOG)) writeFileSync(LOG, "# Kiro log\n");
  appendFileSync(LOG, `${entry(event)}\n`);
  console.log(`task-evidence: logged to ${LOG}`);
} catch (error) {
  console.log(`task-evidence: could not log (${error.message})`);
}
