// The only logger in the Worker (ops-hardening R7.4). It accepts the fields of `LogEventSchema`
// and nothing else, so no request content can be written by accident: there is no field to hold
// it, and the string fields are patterns that free text does not match.
import { z } from "zod";
export const LOG_EVENTS = [
  "unhandled", "limits_unavailable", "telemetry_failed", "room_state_invalid", "env_missing",
  "analyze_attempt", "analyze_misconfigured", "response_invalid", "lab_unavailable", "room_call_failed",
  "socket_failed", "guardian_lookup_failed", "telegram_failed", "message_dropped", "log_rejected",
  "room_delete_failed", "room_mark_failed", "tombstone_bad_row",
] as const;
const ERROR_EVENTS: ReadonlySet<string> = new Set([
  "unhandled", "limits_unavailable", "telemetry_failed", "room_state_invalid", "env_missing",
  "analyze_misconfigured", "response_invalid", "lab_unavailable", "room_call_failed", "guardian_lookup_failed", "log_rejected",
  "room_delete_failed", "room_mark_failed", "tombstone_bad_row",
]);
export const LogEventSchema = z.object({
  event: z.enum(LOG_EVENTS),
  route: z.string().regex(/^[A-Za-z0-9_/:.*-]{1,48}$/).optional(),
  kind: z.string().regex(/^[A-Za-z_]{1,40}$/).optional(),
  status: z.int().optional(),
  provider: z.enum(["groq", "workers_ai", "lexicon", "telegram"]).optional(),
  model: z.string().regex(/^[A-Za-z0-9_./:@-]{1,64}$/).optional(),
  latencyMs: z.int().nonnegative().optional(),
  outcome: z.string().regex(/^[a-z_]{1,24}$/).optional(),
  count: z.int().nonnegative().optional(),
  /** A random server-made tombstone id (letters, digits, - and _). Never caller text. */
  id: z.string().regex(/^[A-Za-z0-9_-]{8,40}$/).optional(),
}).strict();
export type LogEvent = z.input<typeof LogEventSchema>;
/** The name of an error as a `kind`, or "Error" when it is not a plain identifier. Never the message. */
export function errorKind(error: unknown): string {
  return error instanceof Error && /^[A-Za-z_]{1,40}$/.test(error.name) ? error.name : "Error";
}
export type LogSink = (line: string, event: string) => void;
const consoleSink: LogSink = (line, event) => (ERROR_EVENTS.has(event) ? console.error(line) : console.warn(line));
/** Writes one JSON line. An event that fails the schema is replaced by `log_rejected`, with no content. */
export function log(event: LogEvent, sink: LogSink = consoleSink): void {
  const parsed = LogEventSchema.safeParse(event);
  if (parsed.success) return sink(JSON.stringify(parsed.data), parsed.data.event);
  sink(JSON.stringify({ event: "log_rejected" }), "log_rejected");
}
