// Renders packages/corpus/datasheet.md. Every number comes from the scripts and the
// manifest passed in. Pure, with no date, so the same data gives the same text.
import { FAMILIES, LANGS } from "./corpus-schema.mjs";
import { SPLIT_NAMES } from "./split.mjs";

const BENIGN_KIND_ORDER = ["bank_callback", "delivery", "appointment", "insurance", "family", "utility"];
const SCRIPT_TYPES = ["latin", "native", "mixed"];

const count = (rows, test) => rows.filter(test).length;
const row = (cells) => `| ${cells.join(" | ")} |`;

function table(headers, rows) {
  return [row(headers), row(headers.map(() => "---")), ...rows.map(row)].join("\n");
}

function perLang(rows, test) {
  const counts = LANGS.map((lang) => count(rows, (r) => r.lang === lang && test(r)));
  return [...counts, counts.reduce((a, b) => a + b, 0)];
}

function languageTable(all) {
  const rows = LANGS.map((lang) => {
    const mine = all.filter((r) => r.lang === lang);
    return [lang, mine.length, count(mine, (r) => r.review === "done"), count(mine, (r) => r.review === "pending")];
  });
  return table(["lang", "scripts", "review done", "review pending"], rows);
}

function scriptTypeTable(all) {
  const rows = LANGS.map((lang) => [lang, ...SCRIPT_TYPES.map((t) => count(all, (r) => r.lang === lang && r.script === t))]);
  return table(["lang", ...SCRIPT_TYPES], rows);
}

function familyTable(all) {
  const rows = FAMILIES.map((family) => [family, ...perLang(all, (r) => r.family === family)]);
  rows.push(["benign (all kinds)", ...perLang(all, (r) => r.family === "benign")]);
  return table(["family", ...LANGS, "total"], rows);
}

function benignKindTable(all) {
  const rows = BENIGN_KIND_ORDER.map((kind) => [kind, ...perLang(all, (r) => r.benign_kind === kind)]);
  return table(["benign kind", ...LANGS, "total"], rows);
}

function splitTable(splits, manifest) {
  const rows = SPLIT_NAMES.map((name) => {
    const mine = splits[name];
    const scam = count(mine, (r) => r.label === "scam");
    return [name, mine.length, scam, mine.length - scam, manifest.splits[name].sha256];
  });
  return table(["split", "scripts", "scam", "benign", "sha256"], rows);
}

function strataTable(splits) {
  const families = [...FAMILIES, "benign"];
  const rows = SPLIT_NAMES.flatMap((name) =>
    families.map((family) => [name, family, ...perLang(splits[name], (r) => r.family === family)]),
  );
  return table(["split", "family", ...LANGS, "total"], rows);
}

function percent(ratios) {
  return SPLIT_NAMES.map((name) => `${Math.round(ratios[name] * 100)}% ${name}`).join(", ");
}

function actualShares(splits, total) {
  return SPLIT_NAMES.map((name) => `${Math.round((100 * splits[name].length) / total)}% ${name}`).join(", ");
}

const PROSE = {
  composition: `## Sources and collection

The corpus is synthetic. Each script is an invented call written for this project. No call
recording, transcript, victim report or real person was used, and every script follows the
rules in \`SCHEMA.md\`: no real phone, account, card or UPI numbers, and only generic
descriptors such as "Cyber Crime Branch" instead of real agencies or officials. The turns are
written to look like speech recogniser output, not like polished prose. Drafts were produced
with the help of a language model; see \`docs/DECISIONS.md\` (D10) for the agent roles.`,
  review: `## Review status

Hindi and Tamil scripts stay \`review: "pending"\` until a fluent speaker has read them, so the
pending counts above are the share of the corpus that has not had that review. Results on
pending scripts are provisional.`,
  demo: `## Demo scripts
\`demo/demo.jsonl\` holds 3 or 4 purpose-written calls that the Replay page plays. They are not
part of this corpus: they sit outside \`data/\`, are never split, and are never a source for a
lexicon, a prompt or an evaluation number. A validator (\`pnpm validate-demo\`) fails if a demo id or
turn text also appears in \`data/all/\`, if a lexicon or prompt cites a demo id, or if a lexicon-only
replay does not reach the stage a demo script expects. Hindi and Tamil demo scripts stay
\`review: "pending"\` until a fluent speaker has read them.`,
  use: `## Intended use

- Building phrase lists for the Keen engine from the **train** split.
- Tuning weights and thresholds on the **dev** split.
- Evaluating the engine on the **heldout** split, at most three times in total, with each run
  logged in \`docs/DECISIONS.md\`.
- Teaching and demonstrating how a scam call is structured, in Rehearsal and in awareness
  sessions.`,
  misuse: `## Misuse risks and limits

- **Not real calls.** Numbers measured on this corpus describe how the engine handles these
  invented scripts. They say nothing certain about real calls, real speech recognition errors
  or real accents. Do not quote them as real-world accuracy.
- **Not a base rate.** The share of benign scripts was chosen to test false alarms, not to
  mirror how often people receive scam calls.
- **Coverage.** There are eight scam families and three languages. A scam outside them is not
  tested at all.
- **Tuning on heldout.** Reading the heldout split to write phrases, prompts or weights makes
  every later heldout number meaningless. The split is read-only and a hook blocks writes to it.
- **Scam playbook.** The scripts describe common scam structure that is already widely
  published. Do not use them to train a system that makes scam calls, clones voices to run
  them, or keeps a caller talking.
- **Unreviewed Hindi and Tamil.** Pending scripts may contain unnatural phrasing.`,
  license: `## License

Creative Commons Attribution 4.0 International (CC BY 4.0). See \`LICENSE\`. The code in this
repository is MIT.`,
};

function totals(all) {
  const scam = count(all, (r) => r.label === "scam");
  return `${all.length} scripts: ${scam} scam and ${all.length - scam} benign`;
}

/**
 * @param {{ all: readonly object[], splits: Record<string, readonly object[]>, manifest: object }} input
 */
export function renderDatasheet({ all, splits, manifest }) {
  const sections = [
    "# Datasheet: Keen synthetic call-script corpus",
    "Generated by `node scripts/split-corpus.mjs` from the data in `data/`. Do not edit the counts by hand; run `node scripts/split-corpus.mjs --datasheet` to refresh them.",
    PROSE.composition,
    `## Composition\n\n${totals(all)}.\n\n### Languages and review\n\n${languageTable(all)}\n\n### How Hindi and Tamil are written\n\n${scriptTypeTable(all)}\n\n### Families\n\n${familyTable(all)}\n\n### Benign look-alikes\n\n${benignKindTable(all)}`,
    PROSE.review,
    PROSE.demo,
    `## Split\n\nSeed ${manifest.seed}, ratios ${percent(manifest.ratios)}. Each stratum (family, label, language) is shuffled with a seeded generator and cut once, with round(0.2n) scripts to heldout and to dev. Strata are small, so rounding gives actual shares of ${actualShares(splits, all.length)}. The split is never re-run. Hashes are in \`data/split-manifest.json\`.\n\n${splitTable(splits, manifest)}\n\n### Split by family and language\n\n${strataTable(splits)}`,
    PROSE.use,
    PROSE.misuse,
    PROSE.license,
  ];
  return `${sections.join("\n\n")}\n`;
}
