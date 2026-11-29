// Everything POST /api/analyze checks before it spends a limit or calls a model: the station
// token, the content type, the size, the schema, and the re-redaction of the window.
import { AnalyzeRequestSchema, redactWindow } from "@keen/engine";
import type { AnalyzeRequest } from "@keen/engine";
import { verifyToken } from "../signing/tokens.ts";
import { log } from "../log.ts";
import type { TokenClaims } from "../signing/tokens.ts";
import { AI_CONFIG } from "./config.ts";
import { MESSAGES } from "./messages.ts";
const BEARER = /^Bearer (\S+)$/;
// Claims when the header holds a genuine, unexpired token with role "station"; otherwise null.
// The check is MAC and expiry only: it never asks the session room (D15).
export async function authenticateStation(
  header: string | undefined,
  hmacKey: string | undefined,
  nowMs: number,
): Promise<TokenClaims | null> {
  const token = BEARER.exec(header ?? "")?.[1];
  if (token === undefined) return null;
  if (hmacKey === undefined || hmacKey === "") {
    log({ event: "analyze_misconfigured", route: "analyze", kind: "no_hmac_key" });
    return null;
  }
  const claims = await verifyToken(token, hmacKey, Math.floor(nowMs / 1000));
  return claims?.role === "station" ? claims : null;
}
export type InputFailure = Readonly<{ ok: false; status: 400 | 413 | 415; error: string }>;
export type AnalyzeInput = Readonly<{ ok: true; request: AnalyzeRequest }> | InputFailure;
const fail = (status: 400 | 413 | 415, error: string): InputFailure => ({ ok: false, status, error });
// Reads at most `max` bytes. Returns null when the body is longer, without buffering the rest.
async function readLimited(req: Request, max: number): Promise<string | null> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) return null;
  const reader = req.body?.getReader();
  if (reader === undefined) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}
// Checks run in order: 415, 413, 400 (requirement 3.4). A body `sessionId` must equal the token's (3.5).
export async function readAnalyzeInput(req: Request, sessionId: string): Promise<AnalyzeInput> {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return fail(415, MESSAGES.notJson);
  }
  const text = await readLimited(req, AI_CONFIG.maxBodyBytes);
  if (text === null) return fail(413, MESSAGES.tooLarge);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail(400, MESSAGES.badRequest);
  }
  const parsed = AnalyzeRequestSchema.safeParse(json);
  if (!parsed.success) return fail(400, MESSAGES.badRequest);
  if (parsed.data.sessionId !== undefined && parsed.data.sessionId !== sessionId) return fail(400, MESSAGES.badRequest);
  return { ok: true, request: parsed.data };
}
// The browser already redacted, but the Worker never trusts that. The whole window is redacted
// together, so a number dictated across two utterances is caught (D19).
export function redactRequest(request: AnalyzeRequest): AnalyzeRequest {
  const texts = redactWindow(request.window.map((u) => u.text));
  return { ...request, window: request.window.map((u, i) => ({ ...u, text: texts[i] ?? u.text })) };
}
