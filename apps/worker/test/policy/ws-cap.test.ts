// ops-hardening 2.5 (R5.3, D26): a room message over 4 KB is dropped and counted, never parsed.
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseClientMessage } from "../../src/room/roles.ts";
import { Harness, sock } from "../switchboard/room/helpers.ts";

afterEach(() => vi.restoreAllMocks());
const big = (n: number) => JSON.stringify({ type: "utterance", id: "u1", t: 0, text: "x".repeat(n) });

describe("room message cap (R5.3)", () => {
  it("answers too_large for a valid message over 4096 bytes without calling JSON.parse", () => {
    const parse = vi.spyOn(JSON, "parse");
    expect(parseClientMessage(big(5000), "station")).toEqual({ ok: false, code: "too_large" });
    expect(parse).not.toHaveBeenCalled();
  });

  it("counts bytes, not characters: Devanagari text under 4096 characters can still be too large", () => {
    const text = "\u0915".repeat(1500); // 1,500 characters, 4,500 bytes in UTF-8
    const raw = JSON.stringify({ type: "utterance", id: "u1", t: 0, text });
    expect(raw.length).toBeLessThan(4096);
    expect(parseClientMessage(raw, "station")).toEqual({ ok: false, code: "too_large" });
  });

  it("a message just under the cap is parsed (and judged by its schema: a 500-character text limit applies)", () => {
    expect(parseClientMessage(big(3900), "station")).toEqual({ ok: false, code: "bad_message" });
    expect(parseClientMessage(big(400), "station").ok).toBe(true);
  });

  it("each oversized message counts as invalid, so ten close the socket with 1008", () => {
    const h = new Harness();
    h.step({ kind: "init", meta: h.meta, guardians: [] } as never);
    h.sockets = [sock("st1", "station")];
    h.step({ kind: "connect", socket: h.sockets[0] } as never);
    let closed = false;
    for (let i = 0; i < 10; i += 1) {
      h.step({ kind: "message", socket: h.sockets[0], raw: big(5000) } as never);
      closed = h.last.some((e) => e.kind === "close" && (e as { code: number }).code === 1008);
    }
    expect(closed).toBe(true);
  });
});
