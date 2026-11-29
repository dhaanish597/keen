import { formatMmSs } from "./format.ts";

export type LogKind = "final" | "error" | "info";

export interface LogEntry {
  readonly id: number;
  readonly kind: LogKind;
  readonly elapsedMs: number;
  readonly text: string;
  readonly confidence: number | null;
  readonly flags: readonly string[];
}

/** Masks runs of four or more digits (any script, spaces or hyphens between) in copied text. */
export function maskDigits(text: string): string {
  return text.replace(/\p{Nd}(?:[\s-]?\p{Nd}){3,}/gu, "[NUM]");
}

export function formatLogLine(entry: LogEntry): string {
  const kind = entry.kind.toUpperCase();
  const conf = entry.confidence === null ? "" : ` conf ${entry.confidence.toFixed(2)}`;
  const flags = entry.flags.length > 0 ? ` [${entry.flags.join("; ")}]` : "";
  return `[${formatMmSs(entry.elapsedMs)}] ${kind}${conf}: ${maskDigits(entry.text)}${flags}`;
}

export interface ReportInput {
  readonly generatedAt: string;
  readonly userAgent: string;
  readonly settings: readonly string[];
  readonly entries: readonly LogEntry[];
}

export function buildReport(input: ReportInput): string {
  return [
    `Keen spike log, ${input.generatedAt}`,
    `User agent: ${input.userAgent}`,
    ...input.settings,
    "",
    ...input.entries.map(formatLogLine),
  ].join("\n");
}
