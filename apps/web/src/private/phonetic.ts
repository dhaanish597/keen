// A small, fixed phonetic key so one word written in Latin, Devanagari or Tamil letters can be recognised as the same word
// (bugfix-secret-word-mask, Expected 3). The key is the word's consonant skeleton in coarse classes: vowels, vowel length and
// doubled consonants drop out. It is a table lookup with no dependency and no model. It is built for Indian words and names
// as they are romanised ("neelam" = नीलम = நீலம்). It cannot tell apart two words with the same skeleton, and it misses a word
// that is spoken very differently from how it is written; masking an extra word is harmless, so that trade is accepted.
export type Script = "latin" | "devanagari" | "tamil" | "other";
const DEVANAGARI = /[\u0900-\u097F]/u;
const TAMIL = /[\u0B80-\u0BFF]/u;
export function scriptOf(word: string): Script {
  if (DEVANAGARI.test(word)) return "devanagari";
  if (TAMIL.test(word)) return "tamil";
  return /^[\p{Script=Latin}]+$/u.test(word.normalize("NFD").replace(/\p{M}/gu, "")) ? "latin" : "other";
}
/** One letter per consonant class: K velar, C palatal and sibilant, T dental and retroflex, P labial, N nasal, and so on. */
const classes = (letters: string, klass: string): ReadonlyMap<string, string> => new Map([...letters].map((c) => [c, klass]));
const DEVANAGARI_TABLE = new Map<string, string>([
  ...classes("कखगघ\u0958\u0959\u095A", "K"), ...classes("चछजझशषस\u095B", "C"), ...classes("टठडढतथदध", "T"), ...classes("पफबभ\u095E", "P"),
  ...classes("ङञणनम\u0902\u0901", "N"), ...classes("यय\u095F", "Y"), ...classes("र\u095C\u095D", "R"), ...classes("लळ", "L"), ...classes("व", "V"), ...classes("ह", "H"),
]);
const TAMIL_TABLE = new Map<string, string>([
  ...classes("க", "K"), ...classes("சஜஷஸஶ", "C"), ...classes("டத", "T"), ...classes("ப", "P"), ...classes("ஙஞணநமன", "N"),
  ...classes("ய", "Y"), ...classes("ரற", "R"), ...classes("லளழ", "L"), ...classes("வ", "V"), ...classes("ஹ", "H"),
]);
const NUKTA = "\u093C";
const VIRAMA = new Set(["\u094D", "\u0BCD"]);
const ROMAN_PAIRS: ReadonlyMap<string, string> = new Map([
  ["chh", "C"], ["ch", "C"], ["sh", "C"], ["jh", "C"], ["kh", "K"], ["gh", "K"], ["ck", "K"], ["th", "T"], ["dh", "T"], ["ph", "P"], ["bh", "P"],
]);
const ROMAN_ONE: ReadonlyMap<string, string> = new Map([
  ...classes("kgq", "K"), ...classes("jsz", "C"), ...classes("td", "T"), ...classes("pbf", "P"), ...classes("nm", "N"),
  ...classes("l", "L"), ...classes("r", "R"), ...classes("vw", "V"), ...classes("y", "Y"), ...classes("h", "H"),
]);
/** Builds a key from a stream of consonant classes: a class that repeats with no vowel between folds into one. */
class KeyBuilder {
  private out = "";
  private joined = false;
  /** `bare` is true when the next letter follows with no vowel between (Roman letters), false when a vowel is understood (Indic). */
  push(klass: string, bare: boolean): void {
    if (!(this.joined && this.out.endsWith(klass))) this.out += klass;
    this.joined = bare;
  }
  vowel(): void {
    this.joined = false;
  }
  /** A virama or a cluster keeps the next consonant joined to this one. */
  join(): void {
    this.joined = true;
  }
  get key(): string {
    return this.out;
  }
}
function romanKey(word: string): string {
  const text = word.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z]/g, "");
  const builder = new KeyBuilder();
  for (let i = 0; i < text.length; ) {
    const pair = [text.slice(i, i + 3), text.slice(i, i + 2)].find((chunk) => ROMAN_PAIRS.has(chunk));
    const one = text.charAt(i);
    if (pair !== undefined) {
      builder.push(ROMAN_PAIRS.get(pair) as string, true);
      i += pair.length;
    } else if (one === "x") {
      builder.push("K", true);
      builder.push("C", true);
      i += 1;
    } else if (one === "c") {
      builder.push("eiy".includes(text.charAt(i + 1)) && i + 1 < text.length ? "C" : "K", true);
      i += 1;
    } else {
      const klass = ROMAN_ONE.get(one);
      if (klass === undefined) builder.vowel();
      else builder.push(klass, true);
      i += 1;
    }
  }
  return builder.key;
}
function indicKey(word: string, table: ReadonlyMap<string, string>): string {
  const chars = [...word.normalize("NFD")];
  const builder = new KeyBuilder();
  chars.forEach((char, i) => {
    const next = chars[i + 1];
    const base = char === "ड" || char === "ढ" ? (next === NUKTA ? "R" : "T") : table.get(char);
    if (VIRAMA.has(char)) builder.join();
    else if (base !== undefined) builder.push(base, false);
    else if (char !== NUKTA) builder.vowel();
  });
  return builder.key;
}
/** The consonant skeleton of a word in any of the three scripts. Empty when the script is not one of them or no consonant is found. */
export function phoneticKey(word: string): string {
  const script = scriptOf(word);
  if (script === "latin") return romanKey(word);
  if (script === "devanagari") return indicKey(word, DEVANAGARI_TABLE);
  if (script === "tamil") return indicKey(word, TAMIL_TABLE);
  return "";
}
/** Two words in different scripts with the same key of at least two consonants. */
export function crossScriptMatch(a: string, b: string): boolean {
  const [sa, sb] = [scriptOf(a), scriptOf(b)];
  if (sa === "other" || sb === "other" || sa === sb) return false;
  const key = phoneticKey(a);
  return key.length >= 2 && key === phoneticKey(b);
}
