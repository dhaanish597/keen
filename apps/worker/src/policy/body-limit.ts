// Request size limits (ops-hardening R5.1, R5.2). Three cases, none of which buffers a body:
//   - a declared Content-Length over the limit is refused at once, before any handler runs;
//   - a route that takes no body is refused when the first byte arrives;
//   - any other body is passed on through a counting stream, so a chunked body that grows past
//     the limit fails the read, before anything is parsed, stored or sent to a model. The body is
//     read only when the handler reads it, so an auth failure still happens before any read (D15).
import type { Context } from "hono";
import type { AppEnv } from "../app.ts";
export class BodyTooLargeError extends Error {
  constructor() {
    super("request body over the route limit");
    this.name = "BodyTooLargeError";
  }
}
export type BodyVerdict = "ok" | "too_large" | "bad_length";
async function hasFirstByte(body: ReadableStream<Uint8Array>): Promise<boolean> {
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return false;
      if (value.byteLength > 0) return true;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
function counting(body: ReadableStream<Uint8Array>, max: number): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let seen = 0;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) return controller.close();
      seen += value.byteLength;
      if (seen <= max) return controller.enqueue(value);
      await reader.cancel().catch(() => undefined);
      controller.error(new BodyTooLargeError());
    },
    cancel: (reason) => reader.cancel(reason),
  }, { highWaterMark: 0 });
}
function declaredLength(headers: Headers): number | null | "bad" {
  const value = headers.get("content-length");
  if (value === null || headers.has("transfer-encoding")) return null;
  return /^\d{1,12}$/.test(value) ? Number(value) : "bad";
}
export async function limitBody(c: Context<AppEnv>, max: number): Promise<BodyVerdict> {
  const raw = c.req.raw;
  const declared = declaredLength(raw.headers);
  if (declared === "bad") return "bad_length";
  if (declared !== null && declared > max) return "too_large";
  if (raw.body === null) return "ok";
  if (max === 0) {
    if (await hasFirstByte(raw.body)) return "too_large";
    c.req.raw = new Request(raw.url, { method: raw.method, headers: raw.headers });
    return "ok";
  }
  c.req.raw = new Request(raw, { body: counting(raw.body, max), duplex: "half" } as RequestInit);
  return "ok";
}
