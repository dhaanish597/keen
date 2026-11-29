// The Hono `onError` handler (ops-hardening R7.6). It logs the route pattern and the error name,
// never `error.message`: V8's JSON.parse messages quote the input, so a message can hold caller text.
import type { Context } from "hono";
import type { AppEnv } from "../app.ts";
import { apiError } from "../errors.ts";
import { type LogSink, log } from "../log.ts";
import { BodyTooLargeError } from "./body-limit.ts";
import { matchPolicy } from "./routes.ts";
const KIND = /^[A-Za-z_]{1,40}$/;
export function unhandled(error: Error, c: Context<AppEnv>, sink?: LogSink): Response {
  // A body that grew past its limit while the handler read it is a refusal, not a fault.
  if (error instanceof BodyTooLargeError) return apiError(413, "api.error.too_large");
  const route = matchPolicy(c.req.method, c.req.path)?.path ?? "unmatched";
  log({ event: "unhandled", route, kind: KIND.test(error.name) ? error.name : "Error" }, sink);
  return apiError(500, "api.error.server");
}
