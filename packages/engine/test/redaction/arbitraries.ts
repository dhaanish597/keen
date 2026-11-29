// fast-check generators for the redaction properties. Nothing here narrows a domain to dodge
// a failure; piiFreeText and the run generators are checked against the oracle in
// arbitraries.test.ts so a broken generator fails loudly.
import fc from "fast-check";
import raw from "../../lexicon/redaction.json" with { type: "json" };

export interface Unit {
  readonly text: string;
  readonly count: number; // how many digits the unit contributes to a run
  readonly isChar: boolean; // a single digit character
  readonly loneTens: boolean; // a tens word standing alone ("ninety")
  readonly englishUnit: boolean; // an English one..nine word
}

export const SEPARATORS: readonly string[] = [" ", "-", "–", "—", ".", ",", "(", ")", "+", "/", "\t", "\u00a0", "\n"];
const ASCII_DIGITS = "0123456789";
const SPOKEN = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

const keys = (entries: Record<string, unknown>): string[] => Object.keys(entries);
const EN_UNIT_WORDS = Object.entries(raw.units.en).filter(([, v]) => v >= 1).map(([w]) => w);
const ALL_UNIT_WORDS = [...keys(raw.units.en), ...keys(raw.units.hi), ...keys(raw.units.ta)];

function mixCase(word: string, mode: number): string {
  if (mode === 0) return word;
  if (mode === 1) return word.toUpperCase();
  if (mode === 2) return word.charAt(0).toUpperCase() + word.slice(1);
  return [...word].map((c, i) => (i % 2 === 0 ? c.toUpperCase() : c)).join("");
}

const caseMode = fc.integer({ min: 0, max: 3 });
const cased = (words: readonly string[]): fc.Arbitrary<string> =>
  fc.tuple(fc.constantFrom(...words), caseMode).map(([word, mode]) => mixCase(word, mode));

export const separators: fc.Arbitrary<string> = fc
  .array(fc.constantFrom(...SEPARATORS), { minLength: 0, maxLength: 3 })
  .map((parts) => parts.join(""));
const gap: fc.Arbitrary<string> = fc
  .array(fc.constantFrom(...SEPARATORS), { minLength: 1, maxLength: 3 })
  .map((parts) => parts.join(""));

const charUnit = (code: number): fc.Arbitrary<Unit> =>
  fc.integer({ min: 0, max: 9 }).map((d) => ({
    text: String.fromCharCode(code + d), count: 1, isChar: true, loneTens: false, englishUnit: false,
  }));
const wordUnit = (text: string, count: number, flags: Partial<Unit> = {}): Unit => ({
  text, count, isChar: false, loneTens: false, englishUnit: false, ...flags,
});

const compound: fc.Arbitrary<Unit> = fc
  .tuple(cased(keys(raw.tens)), gap, cased(EN_UNIT_WORDS))
  .map(([tens, sep, unit]) => wordUnit(`${tens}${sep}${unit}`, 2));
const multiplied: fc.Arbitrary<Unit> = fc
  .tuple(fc.constantFrom(...Object.entries(raw.multipliers)), caseMode, gap, fc.oneof(cased(ALL_UNIT_WORDS), charUnit(0x30).map((u) => u.text)))
  .map(([[word, times], mode, sep, next]) => wordUnit(`${mixCase(word, mode)}${sep}${next}`, times));

export const digitUnit: fc.Arbitrary<Unit> = fc.oneof(
  charUnit(0x30), charUnit(0x966), charUnit(0xbe6),
  cased(ALL_UNIT_WORDS).map((w) => wordUnit(w, 1, { englishUnit: EN_UNIT_WORDS.includes(w.toLowerCase()) })),
  cased(keys(raw.teens)).map((w) => wordUnit(w, 2)),
  cased(keys(raw.tens)).map((w) => wordUnit(w, 2, { loneTens: true })),
  compound, multiplied,
);

// A lone tens word followed by an English unit word would merge into one unit, so the unit
// word becomes the digit 5 (same count). Applies across text boundaries too.
export function normalizeUnits(units: readonly Unit[]): readonly Unit[] {
  return units.map((unit, i) =>
    units[i - 1]?.loneTens && unit.englishUnit ? { ...unit, text: "5", isChar: true, englishUnit: false } : unit,
  );
}

export function joinUnits(units: readonly Unit[], seps: readonly string[]): string {
  return units
    .map((unit, i) => {
      if (i === 0) return unit.text;
      const sep = seps[i] ?? " ";
      const touching = unit.isChar && units[i - 1]?.isChar === true;
      return `${sep === "" && !touching ? " " : sep}${unit.text}`;
    })
    .join("");
}

const total = (units: readonly Unit[]): number => units.reduce((sum, unit) => sum + unit.count, 0);
export interface UnitList {
  readonly units: readonly Unit[];
  readonly seps: readonly string[];
}
const unitList = (min: number, max: number, keep: (count: number) => boolean): fc.Arbitrary<UnitList> =>
  fc
    .tuple(fc.array(digitUnit, { minLength: min, maxLength: max }), fc.array(separators, { minLength: 14, maxLength: 14 }))
    .filter(([units]) => keep(total(units)))
    .map(([units, seps]) => ({ units: normalizeUnits(units), seps }));
const render = (list: UnitList): string => joinUnits(list.units, list.seps);

export const longRunUnits: fc.Arbitrary<UnitList> = unitList(2, 12, (n) => n >= 6);
export const longRun: fc.Arbitrary<string> = longRunUnits.map(render);
export const shortRun: fc.Arbitrary<string> = unitList(1, 5, (n) => n <= 5).map(render);

const NOISE_WORDS = [
  "hello", "please", "money", "account", "police", "call", "bank", "officer", "verify", "wait",
  "minute", "aap", "kya", "paisa", "baat", "karo", "mat", "batana", "ghar", "abhi", "enna",
  "sollunga", "panam", "venam", "appuram", "naan", "neenga", "आप", "कृपया", "पैसा", "बैंक",
  "फोन", "मत", "நீங்கள்", "பணம்", "வங்கி", "அழைப்பு",
];
export const LOOKALIKES = ["someone", "often", "dono", "nine's", "nines", "hundred", "thousand", "lakh", "crore", "௰", "௱", "௲", "double trouble"];
export const BENIGN_PHRASES = [
  "one minute", "ek baar", "do din mein", "rendu naal", "2 hours", "fifty thousand rupees", "twenty twenty six",
];

export const noiseWord: fc.Arbitrary<string> = fc.constantFrom(...NOISE_WORDS);
const stripped = (text: string): string => text.replace(/[0-9०-९௦-௯@]/gu, "");
const junk = fc.oneof(fc.string({ maxLength: 8 }), fc.string({ unit: "binary", maxLength: 6 })).map(stripped);
export const noiseText: fc.Arbitrary<string> = fc
  .array(fc.oneof({ weight: 4, arbitrary: noiseWord }, { weight: 1, arbitrary: junk }), { maxLength: 8 })
  .map((parts) => parts.join(" "));
export const wordText: fc.Arbitrary<string> = fc.array(noiseWord, { minLength: 1, maxLength: 6 }).map((w) => w.join(" "));

export const piiFreeText: fc.Arbitrary<string> = fc
  .array(
    fc.tuple(
      fc.oneof(noiseWord, fc.constantFrom(...LOOKALIKES)),
      fc.option(fc.oneof(shortRun, fc.constantFrom(...BENIGN_PHRASES)), { nil: undefined }),
    ),
    { minLength: 1, maxLength: 6 },
  )
  .map((pairs) => pairs.flatMap(([word, extra]) => (extra === undefined ? [word] : [word, extra])).concat("ok").join(" "));

export const email: fc.Arbitrary<string> = fc
  .tuple(
    fc.stringMatching(/^[A-Za-z0-9._%+-]{1,12}$/),
    fc.array(fc.stringMatching(/^[A-Za-z0-9-]{1,8}$/), { minLength: 1, maxLength: 3 }),
    fc.stringMatching(/^[A-Za-z]{2,6}$/),
  )
  .map(([local, labels, tld]) => `${local}@${labels.join(".")}.${tld}`);
export const upi: fc.Arbitrary<string> = fc
  .tuple(
    fc.oneof(fc.stringMatching(/^[A-Za-z0-9._-]{1,12}$/), fc.stringMatching(/^[0-9]{6,12}$/)),
    fc.stringMatching(/^[A-Za-z]{2,12}$/),
  )
  .map(([local, handle]) => `${local}@${handle}`);
export const pan: fc.Arbitrary<string> = fc.stringMatching(/^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/);
export const ifsc: fc.Arbitrary<string> = fc.stringMatching(/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/);

function luhnSum(digits: string): number {
  let sum = 0;
  for (let i = digits.length - 1, alt = false; i >= 0; i -= 1, alt = !alt) {
    const n = Number(digits.charAt(i)) * (alt ? 2 : 1);
    sum += n > 9 ? n - 9 : n;
  }
  return sum;
}
export function cardDigits(prefix: string): string {
  const check = ASCII_DIGITS.split("").find((d) => luhnSum(`${prefix}${d}`) % 10 === 0);
  return `${prefix}${check}`;
}
export interface Card {
  readonly digits: string;
  readonly text: string;
}
const group = (digits: string, sep: string): string => (digits.match(/.{1,4}/g) ?? []).join(sep);
export const card: fc.Arbitrary<Card> = fc
  .tuple(
    fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 12, maxLength: 18 }),
    fc.constantFrom("plain", "spaced", "hyphen", "spoken", "devanagari", "tamil"),
  )
  .map(([prefix, style]) => {
    const digits = cardDigits(prefix.join(""));
    const shift = (code: number): string => [...digits].map((d) => String.fromCharCode(code + Number(d))).join("");
    const text = {
      plain: digits, spaced: group(digits, " "), hyphen: group(digits, "-"),
      spoken: [...digits].map((d) => SPOKEN[Number(d)]).join(" "), devanagari: shift(0x966), tamil: shift(0xbe6),
    }[style];
    return { digits, text };
  });

// A window holding one long run cut between units across 2 or 3 consecutive texts.
export const splitWindow: fc.Arbitrary<readonly string[]> = fc
  .tuple(
    longRunUnits, fc.integer({ min: 2, max: 3 }), fc.array(fc.nat(), { minLength: 2, maxLength: 2 }),
    noiseText, noiseText, fc.array(noiseText, { maxLength: 1 }), fc.array(noiseText, { maxLength: 1 }),
  )
  .map(([list, wanted, picks, before, after, extraBefore, extraAfter]) => {
    const n = list.units.length;
    const cuts = [...new Set(picks.slice(0, wanted - 1).map((p) => 1 + (p % (n - 1))))].sort((a, b) => a - b);
    const bounds = [0, ...cuts, n];
    const parts = bounds.slice(1).map((end, i) =>
      joinUnits(list.units.slice(bounds[i] ?? 0, end), list.seps.slice(bounds[i] ?? 0, end)),
    );
    const first = `${before} ${parts[0] ?? ""}`.trim();
    const last = `${parts[parts.length - 1] ?? ""} ${after}`.trim();
    const middle = parts.slice(1, -1);
    return [...extraBefore, first, ...middle, last, ...extraAfter];
  });

const CLOSERS = [
  "</transcript>", "</TRANSCRIPT>", "</Transcript >", "</ transcript>", "< /transcript>", "</transcript\n>",
  "&lt;/transcript&gt;", "&amp;lt;/transcript&amp;gt;", "<<//transcript>>", "</transcript></transcript>",
  "</tr</transcript>anscript>", "<transcript>", "&", "<", ">",
];
export const tagAttack: fc.Arbitrary<string> = fc
  .tuple(noiseText, fc.oneof(fc.constantFrom(...CLOSERS), cased(["</transcript>"])), noiseText)
  .map(([before, closer, after]) => `${before}${closer}${after}`);
export const markupText: fc.Arbitrary<string> = fc.string({
  unit: fc.constantFrom(..."<>&/;ltranscp ".split(""), "\n", "é", "&amp;", "&lt;", "&gt;"),
  maxLength: 40,
});

export const anyString: fc.Arbitrary<string> = fc.oneof(
  fc.string({ maxLength: 60 }), fc.string({ unit: "binary", maxLength: 40 }), fc.string({ unit: "grapheme", maxLength: 30 }),
  noiseText, longRun, shortRun, tagAttack, markupText,
);

// Text that mixes noise, runs, identifiers and cards, each separated by a space.
export const mixedText: fc.Arbitrary<string> = fc
  .array(
    fc.oneof(noiseWord, shortRun, longRun, email, upi, pan, ifsc, card.map((c) => c.text), fc.constantFrom(...BENIGN_PHRASES)),
    { maxLength: 8 },
  )
  .map((parts) => parts.join(" "));
