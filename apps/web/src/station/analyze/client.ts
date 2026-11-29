// POST /api/analyze with the session's station token. Nothing here logs: the body is caller text.
import { AnalyzeResponseSchema, type AnalyzeRequest, type AnalyzeResponse } from "@keen/engine";
export const ANALYZE_TIMEOUT_MS = 8_000;
export type AnalyzeSuccess = Extract<AnalyzeResponse, { ok: true }>;
export type AnalyzeResult =
  | Readonly<{ kind: "ok"; response: AnalyzeSuccess; degraded: boolean }>
  | Readonly<{ kind: "rate_limited" }>
  | Readonly<{ kind: "unauthorized" }>
  | Readonly<{ kind: "failed" }>;
export type AnalyzeDeps = Readonly<{
  fetch: typeof fetch;
  token: string;
  timeoutSignal?: (ms: number) => AbortSignal;
}>;
async function parse(response: Response): Promise<AnalyzeResult> {
  const parsed = AnalyzeResponseSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success || !parsed.data.ok) return { kind: "failed" };
  return { kind: "ok", response: parsed.data, degraded: parsed.data.degraded };
}
export async function analyze(deps: AnalyzeDeps, body: AnalyzeRequest): Promise<AnalyzeResult> {
  const signal = (deps.timeoutSignal ?? AbortSignal.timeout.bind(AbortSignal))(ANALYZE_TIMEOUT_MS);
  try {
    const response = await deps.fetch("/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${deps.token}` },
      body: JSON.stringify(body),
      signal,
    });
    if (response.status === 429) return { kind: "rate_limited" };
    if (response.status === 401) return { kind: "unauthorized" };
    return response.ok ? await parse(response) : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}
export const outcomeOf = (result: AnalyzeResult): "ok" | "degraded" | "rate_limited" | "unauthorized" | "failed" =>
  result.kind === "ok" ? (result.degraded ? "degraded" : "ok") : result.kind;
