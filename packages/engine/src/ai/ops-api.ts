// Response bodies of GET /api/health and GET /api/lab, shared by the Worker and the web app.
// Every object is strict, so a field that holds a secret cannot be added without a test failing.
import { z } from "zod";
import { ProviderSchema } from "../api.ts";
export const OUTCOMES = ["ok", "timeout", "rate_limited", "schema_error", "http_error"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const OutcomeSchema = z.enum(OUTCOMES);
const ProviderHealthSchema = z.object({ configured: z.boolean(), model: z.string().min(1).max(64) }).strict();
export const HealthResponseSchema = z
  .object({
    ok: z.literal(true),
    service: z.literal("keen"),
    version: z.string(),
    providers: z.object({ groq: ProviderHealthSchema, workersAi: ProviderHealthSchema }).strict(),
  })
  .strict();
const Count = z.int().nonnegative();
export const ProviderStatsSchema = z
  .object({
    calls: Count,
    ok: Count,
    retries: Count,
    outcomes: z.record(OutcomeSchema, Count),
    p50Ms: Count.nullable(),
    p95Ms: Count.nullable(),
  })
  .strict();
export const LabResponseSchema = z
  .object({
    ok: z.literal(true),
    windowHours: z.literal(24),
    providers: z.record(ProviderSchema, ProviderStatsSchema),
    degradedResponses: Count,
    totalResponses: Count,
  })
  .strict();
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export type ProviderStats = z.infer<typeof ProviderStatsSchema>;
export type LabResponse = z.infer<typeof LabResponseSchema>;
