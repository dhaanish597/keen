import { describe, expect, it, vi } from "vitest";
import { parseSeanceRoute, stripTokenFragment } from "./route.ts";
const SID = "abcdefghijklmnop";
const TOKEN = "v2.g.abcdefghijklmnop.demo.abcdefghijkl.zzzzzz.ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopq";
describe("parseSeanceRoute (seance-view R1.1, R1.4)", () => {
  it("reads the session id and the token from /seance/<sid>#t=<token>", () => {
    expect(parseSeanceRoute(`/seance/${SID}`, `#t=${TOKEN}`)).toEqual({ kind: "call", sessionId: SID, token: TOKEN });
  });
  it("a call without a fragment has a null token, so the token store is consulted", () => {
    expect(parseSeanceRoute(`/seance/${SID}`, "")).toEqual({ kind: "call", sessionId: SID, token: null });
    expect(parseSeanceRoute(`/seance/${SID}/`, "#")).toEqual({ kind: "call", sessionId: SID, token: null });
  });
  it("/seance and /seance/ are standby", () => {
    expect(parseSeanceRoute("/seance", "")).toEqual({ kind: "standby" });
    expect(parseSeanceRoute("/seance/", "")).toEqual({ kind: "standby" });
  });
  it.each([
    ["/seance/short", ""],
    [`/seance/${SID}x`, ""],
    [`/seance/${SID.slice(1)}`, ""],
    [`/seance/${SID.replace("a", "!")}`, ""],
    [`/seance/${SID}/extra`, ""],
    [`/seance/${SID}`, "#x=1"],
    [`/seance/${SID}`, "#t="],
    [`/seance/${SID}`, "#t=a b"],
    [`/seance/${SID}`, `#t=${"a".repeat(201)}`],
    [`/seance/${SID}`, `#t=${TOKEN}&x=1`],
    [`/seance/${SID}`, "#abc"],
    [`/seance/${SID}`, `#t=${TOKEN}#t=${TOKEN}`],
    ["/seancex", ""],
    ["/seance/%00", ""],
  ])("%s %s is invalid", (path, hash) => {
    expect(parseSeanceRoute(path, hash)).toEqual({ kind: "invalid" });
  });
});
describe("stripTokenFragment (R1.1)", () => {
  it("replaces the history entry with the path and query only", () => {
    const replaceState = vi.fn();
    stripTokenFragment({ history: { state: { a: 1 }, replaceState }, location: { pathname: `/seance/${SID}`, search: "?x=1", hash: `#t=${TOKEN}` } });
    expect(replaceState).toHaveBeenCalledWith({ a: 1 }, "", `/seance/${SID}?x=1`);
  });
  it("does nothing when there is no fragment", () => {
    const replaceState = vi.fn();
    stripTokenFragment({ history: { state: null, replaceState }, location: { pathname: "/seance", search: "", hash: "" } });
    expect(replaceState).not.toHaveBeenCalled();
  });
});
