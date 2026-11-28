#!/usr/bin/env node
// Scans every committable file for secrets. Exit 1 on any finding.
// Prints file:line and the kind of secret only, never the secret itself.
// On macOS it also checks for the exact values stored in the Keychain.
import { existsSync, readFileSync, statSync } from "node:fs";
import { committableFiles } from "./lib/git-files.mjs";
import { createSecretDetector } from "./lib/secret-patterns.mjs";

const MAX_BYTES = 1_000_000;
const findSecrets = createSecretDetector({ includeKeychain: !process.env.CI });

function scanFile(path) {
  if (!existsSync(path) || statSync(path).size > MAX_BYTES) return [];
  const text = readFileSync(path, "utf8");
  if (text.includes("\u0000")) return [];
  return text.split("\n").flatMap((line, index) =>
    findSecrets(line).map((kind) => `${path}:${index + 1}: ${kind}`),
  );
}

const findings = committableFiles().flatMap(scanFile);
if (findings.length > 0) {
  console.error(`secret-scan: ${findings.length} finding(s)`);
  for (const finding of findings) console.error(`  ${finding}`);
  process.exit(1);
}
console.log("secret-scan: clean");
