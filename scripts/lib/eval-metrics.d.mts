// Types for scripts/lib/eval-metrics.mjs, so TypeScript code (keen-mcp) can import it.
import type { Script, BenignKind, CorpusLang, Family } from "./corpus-schema.mjs";
export declare const WINDOW_TURNS: number;
export interface TraceRow {
  readonly turn: number;
  readonly stage: number;
  readonly risk: number;
  readonly events: readonly string[];
}
export interface EngineLike {
  initialState(sessionId: string): unknown;
  step(state: never, input: never): { readonly state: unknown; readonly verdict: { readonly stage: number; readonly risk: number }; readonly events: readonly { readonly type: string }[] };
}
export interface Score {
  readonly id: string;
  readonly family: Family;
  readonly lang: CorpusLang;
  readonly label: "scam" | "benign";
  readonly benign_kind: BenignKind | null;
  readonly review: "pending" | "done";
  readonly moneyTurn: number | null;
  readonly firstStage4: number | null;
  readonly cutInTurn: number | null;
  readonly keenTurn: number | null;
  readonly maxStage: number;
  readonly maxRisk: number;
  readonly warned: boolean;
  readonly lead: number | null;
  readonly falseKeen: boolean;
  readonly falseCutIn: boolean;
}
export interface GroupMetrics {
  readonly scam: { readonly n: number; readonly warned: number; readonly recall: number | null };
  readonly benign: {
    readonly n: number;
    readonly falseKeen: number;
    readonly falseKeenRate: number | null;
    readonly falseCutIn: number;
    readonly falseCutInRate: number | null;
  };
  readonly lead: { readonly n: number; readonly median: number | null };
}
export interface Aggregate {
  readonly overall: GroupMetrics;
  readonly byLang: Readonly<Record<string, GroupMetrics>>;
  readonly byFamily: Readonly<Record<string, GroupMetrics>>;
  readonly byBenignKind: Readonly<Record<string, GroupMetrics>>;
  readonly reviewPending: number;
}
export declare function simulateScript(script: Script, engine: EngineLike): TraceRow[];
export declare function scoreScript(script: Script, rows: readonly TraceRow[]): Score;
export declare function median(values: readonly number[]): number | null;
export declare function groupMetrics(scores: readonly Score[]): GroupMetrics;
export declare function aggregate(scores: readonly Score[]): Aggregate;
