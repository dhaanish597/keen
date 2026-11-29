// The heldout guard blocks writes and mutating shell commands aimed at
// packages/corpus/data/heldout/ (exit 2, reason on stderr) and lets reads through.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";

const HOOK = resolve(import.meta.dirname, "../hooks/heldout-guard.mjs");
const HELD = "packages/corpus/data/heldout";

function run(event) {
  const input = typeof event === "string" ? event : JSON.stringify(event);
  const result = spawnSync("node", [HOOK], { input, encoding: "utf8" });
  return { code: result.status, stderr: result.stderr, stdout: result.stdout };
}

const write = (tool_name, tool_input) => ({ hook_event_name: "preToolUse", tool_name, tool_input });
const shell = (command, extra = {}) => write("execute_bash", { command, ...extra });

describe("write tools", () => {
  test.each([
    ["fs_write", { path: `${HELD}/bank_kyc.jsonl`, text: "x" }],
    ["fs_write", { path: `/Users/someone/BANSHEE/${HELD}/bank_kyc.jsonl`, text: "x" }],
    ["fs_write", { path: `packages/corpus/data/../data/heldout/a.jsonl`, text: "x" }],
    ["fs_write", { path: "packages/corpus/data/HeldOut/a.jsonl", text: "x" }],
    ["str_replace", { path: `${HELD}/a.jsonl`, oldStr: "a", newStr: "b" }],
    ["fs_append", { path: `${HELD}/a.jsonl`, text: "x" }],
    ["delete_file", { path: `${HELD}/a.jsonl` }],
    ["fs_write", { file_path: `${HELD}/a.jsonl`, content: "x" }],
    ["fs_write", { path: `packages\\corpus\\data\\heldout\\a.jsonl`, text: "x" }],
  ])("blocks %s to a heldout path", (tool, input) => {
    const { code, stderr } = run(write(tool, input));
    expect(code).toBe(2);
    expect(stderr).toContain("heldout");
  });

  test.each([
    ["fs_write", { path: "docs/eval/heldout.json", text: "{}" }],
    ["fs_write", { path: "packages/corpus/data/dev/a.jsonl", text: "x" }],
    ["fs_write", { path: "packages/corpus/datasheet.md", text: `see ${HELD}/ for the heldout split` }],
    ["fs_write", { path: "docs/DECISIONS.md", text: `never edit ${HELD}` }],
    ["str_replace", { path: "README.md", oldStr: "a", newStr: `${HELD}/` }],
  ])("allows %s elsewhere, even when the text mentions the folder", (tool, input) => {
    expect(run(write(tool, input)).code).toBe(0);
  });
});

describe("shell commands", () => {
  test.each([
    `rm ${HELD}/bank_kyc.jsonl`,
    `rm -rf ${HELD}`,
    `echo x >> ${HELD}/a.jsonl`,
    `cat a > ${HELD}/a.jsonl`,
    `cat a | tee ${HELD}/a.jsonl`,
    `sed -i '' s/a/b/ ${HELD}/a.jsonl`,
    `perl -pi -e s/a/b/ ${HELD}/a.jsonl`,
    `mv a.jsonl ${HELD}/`,
    `cp a.jsonl ${HELD}/`,
    `touch ${HELD}/a.jsonl`,
    `truncate -s 0 ${HELD}/a.jsonl`,
    `git checkout -- ${HELD}`,
    `git restore ${HELD}/a.jsonl`,
    `git rm -r ${HELD}`,
    `git clean -fd ${HELD}`,
    `cd ${HELD} && rm a.jsonl`,
    `rm -rf packages/corpus/data/{train,dev,heldout}`,
    `node -e "require('fs').writeFileSync('${HELD}/a.jsonl','')"`,
    `python3 -c "open('${HELD}/a.jsonl','w').write('')"`,
    `find ${HELD} -name '*.jsonl' -delete`,
    `chmod 666 ${HELD}/a.jsonl`,
  ])("blocks: %s", (command) => {
    const { code, stderr } = run(shell(command));
    expect(code).toBe(2);
    expect(stderr).toContain("heldout");
  });

  test.each([
    `python3 - <<'EOF'\nopen('${HELD}/a.jsonl','w').write('')\nEOF`,
    `bash <<EOF\nrm ${HELD}/a.jsonl\nEOF`,
    `node - <<'EOF'\nrequire('fs').unlinkSync('${HELD}/a.jsonl')\nEOF`,
    `cat > ${HELD}/a.jsonl <<'EOF'\n{}\nEOF`,
    `cd ${HELD} && echo x > a.jsonl`,
  ])("blocks code and redirects that reach heldout through a heredoc or cd: %#", (command) => {
    expect(run(shell(command)).code).toBe(2);
  });

  test("blocks a mutating command run from a heldout working directory", () => {
    expect(run(shell("touch a.jsonl", { cwd: `/Users/someone/BANSHEE/${HELD}` })).code).toBe(2);
  });

  test.each([
    `cat ${HELD}/bank_kyc.jsonl`,
    `wc -l ${HELD}/*.jsonl`,
    `ls -la ${HELD}`,
    `grep -c '"label":"scam"' ${HELD}/job_task.jsonl`,
    `head -n 1 ${HELD}/job_task.jsonl 2>/dev/null`,
    `shasum -a 256 ${HELD}/job_task.jsonl`,
    `git add ${HELD} packages/corpus/data/train && git commit -m "chore(corpus): T11.6 split" -- ${HELD}`,
    `git diff --stat -- ${HELD}`,
    `git log --oneline -- ${HELD}`,
    `git status --short ${HELD}`,
    `rm docs/eval/heldout.json`,
    `node scripts/eval.mjs --split heldout`,
    `node scripts/split-corpus.mjs --dry-run`,
    `rm -rf /tmp/work && echo done`,
    `echo hello > /tmp/out.txt`,
    `grep -n heldout docs/DECISIONS.md > /tmp/out.txt`,
    `cat > docs/note.md <<'EOF'\nrm -rf ${HELD}/a.jsonl\nthe heldout split is read-only\necho x > ${HELD}/b\nEOF`,
    `cat > packages/corpus/datasheet.md <<EOF\nsee ${HELD}\nEOF\nwc -l ${HELD}/job_task.jsonl`,
  ])("allows: %s", (command) => {
    expect(run(shell(command)).code).toBe(0);
  });

  test("allows reading heldout when the working directory is heldout", () => {
    expect(run(shell("cat a.jsonl", { cwd: `/Users/someone/BANSHEE/${HELD}` })).code).toBe(0);
  });
});

describe("robustness", () => {
  test("an event with no tool input is allowed", () => {
    expect(run({ hook_event_name: "preToolUse" }).code).toBe(0);
  });

  test("an empty or unparseable event is allowed with a note", () => {
    expect(run("").code).toBe(0);
    const bad = run("{not json");
    expect(bad.code).toBe(0);
    expect(bad.stdout).toContain("heldout-guard");
  });

  test("the block message names the rule and what to do, not the file content", () => {
    const { stderr } = run(write("fs_write", { path: `${HELD}/a.jsonl`, text: "SECRETCONTENT" }));
    expect(stderr).toContain("read-only");
    expect(stderr).not.toContain("SECRETCONTENT");
  });
});
