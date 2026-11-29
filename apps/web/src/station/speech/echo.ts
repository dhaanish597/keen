import { normaliseFinal } from "./dedupe.ts";

export interface EchoInput {
  readonly text: string;
  readonly at: number;
  readonly speaking: boolean;
  readonly lastEndAt: number | null;
  readonly cutInText: string;
  readonly graceMs: number;
  readonly overlapThreshold: number;
  readonly minOverlapWords: number;
}

export interface EchoVerdict {
  readonly duringSpeech: boolean;
  readonly shortlyAfterSpeech: boolean;
  readonly overlap: number;
  readonly overlapFlag: boolean;
  readonly possibleSelfEcho: boolean;
}

function words(text: string): readonly string[] {
  const norm = normaliseFinal(text);
  return norm === "" ? [] : norm.split(" ");
}

/** Share of the final's words that also appear in the cut-in text, 0 to 1. */
export function wordOverlap(finalText: string, cutInText: string): number {
  const heard = words(finalText);
  if (heard.length === 0) return 0;
  const spoken = new Set(words(cutInText));
  return heard.filter((word) => spoken.has(word)).length / heard.length;
}

export function classifyEcho(input: EchoInput): EchoVerdict {
  const duringSpeech = input.speaking;
  const shortlyAfterSpeech =
    !input.speaking && input.lastEndAt !== null && input.at - input.lastEndAt <= input.graceMs;
  const overlap = wordOverlap(input.text, input.cutInText);
  const enoughWords = words(input.text).length >= input.minOverlapWords;
  const overlapFlag = enoughWords && overlap >= input.overlapThreshold;
  return {
    duringSpeech,
    shortlyAfterSpeech,
    overlap,
    overlapFlag,
    possibleSelfEcho: duringSpeech || shortlyAfterSpeech || overlapFlag,
  };
}

export function echoFlags(verdict: EchoVerdict): readonly string[] {
  const flags: string[] = [];
  if (verdict.duringSpeech) flags.push("possible self-echo: captured while speaking");
  if (verdict.shortlyAfterSpeech) flags.push("possible self-echo: within 1.5 s after speaking");
  if (verdict.overlapFlag) flags.push(`overlaps cut-in text (${Math.round(verdict.overlap * 100)}%)`);
  if (flags.length > 0 && !verdict.duringSpeech && !verdict.shortlyAfterSpeech) {
    flags.unshift("possible self-echo");
  }
  return flags;
}
/**
 * Live-station 4.5: drop a final captured while the station spoke, or one that repeats
 * the line just spoken. A caller's words shortly after speech with low overlap stay.
 */
export function shouldDropFinal(verdict: EchoVerdict): boolean {
  return verdict.duringSpeech || verdict.overlapFlag;
}
