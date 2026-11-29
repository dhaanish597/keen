// Telemetry rows hold route, provider, model, latency, ok, degraded, retry and outcome. Never content.
import { z } from "zod";
import { OUTCOMES } from "../ai/engine-ai.ts";
import type { Attempt } from "../ai/types.ts";
export const TelemetryRowSchema = z
  .object({
    ts: z.int().nonnegative(),
    route: z.literal("analyze"),
    provider: z.enum(["groq", "workers_ai", "lexicon"]),
    model: z.string().max(64),
    latencyMs: z.int().nonnegative(),
    ok: z.boolean(),
    degraded: z.boolean(),
    retry: z.boolean(),
    outcome: z.enum(OUTCOMES),
  })
  .strict();
export type TelemetryRow = z.infer<typeof TelemetryRowSchema>;
// Copies only the listed fields, so nothing extra on an attempt can reach the table.
export function toTelemetryRows(attempts: readonly Attempt[], ts: number): readonly TelemetryRow[] {
  return attempts.map((a) => ({
    ts,
    route: "analyze",
    provider: a.provider,
    model: a.model,
    latencyMs: a.latencyMs,
    ok: a.ok,
    degraded: a.degraded,
    retry: a.retry,
    outcome: a.outcome,
  }));
}
