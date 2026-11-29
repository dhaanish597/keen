// Types for scripts/lib/corpus-schema.mjs, so TypeScript code (keen-mcp) can import it.
import type { z } from "zod";
export declare const FAMILIES: readonly [
  "digital_arrest",
  "courier_customs",
  "bank_kyc",
  "investment_group",
  "electricity",
  "relative_emergency",
  "tech_support",
  "job_task",
];
export declare const LANGS: readonly ["en", "hi", "ta"];
export declare const BENIGN_KINDS: readonly ["bank_callback", "delivery", "appointment", "insurance", "family", "utility"];
export declare const MIN_TURNS: number;
export type Family = (typeof FAMILIES)[number] | "benign";
export type CorpusLang = (typeof LANGS)[number];
export type BenignKind = (typeof BENIGN_KINDS)[number];
export interface Turn {
  readonly speaker: "caller" | "user";
  readonly text: string;
  readonly t: number;
}
export interface Script {
  readonly id: string;
  readonly family: Family;
  readonly lang: CorpusLang;
  readonly script: "latin" | "native" | "mixed";
  readonly label: "scam" | "benign";
  readonly turns: readonly Turn[];
  readonly stage_marks: readonly Readonly<{ turn: number; stage: number }>[];
  readonly money_turn: number | null;
  readonly benign_kind?: BenignKind;
  readonly review: "pending" | "done";
  readonly notes?: string;
}
export declare const ScriptSchema: z.ZodType<Script>;
export declare function describeIssues(error: z.ZodError): string[];
export declare function checkScript(script: Script, redact: (text: string) => string): string[];
