import { beforeEach, describe, expect, it } from "vitest";
import { clearToken, loadToken, resetDemoTokens, saveToken, tokenKey } from "./token-store.ts";
const SID = "abcdefghijklmnop";
const OTHER = "ponmlkjihgfedcba";
const TOKEN = "v2.g.fake.token.value";
const NOW = 1_800_000_000_000;
class SpyStorage implements Storage {
  readonly map = new Map<string, string>();
  writes: string[] = [];
  get length(): number { return this.map.size; }
  clear(): void { this.map.clear(); }
  getItem(k: string): string | null { return this.map.get(k) ?? null; }
  key(i: number): string | null { return [...this.map.keys()][i] ?? null; }
  removeItem(k: string): void { this.map.delete(k); }
  setItem(k: string, v: string): void { this.writes.push(`${k}=${v}`); this.map.set(k, v); }
}
let session: SpyStorage;
let local: SpyStorage;
beforeEach(() => { session = new SpyStorage(); local = new SpyStorage(); resetDemoTokens(); });
describe("token store (seance-view R1.2, R1.3)", () => {
  it("keeps a live token in sessionStorage under keen.seance.<sid> until it expires", () => {
    saveToken(session, SID, TOKEN, NOW + 1000, false);
    expect(tokenKey(SID)).toBe(`keen.seance.${SID}`);
    expect(session.map.has(`keen.seance.${SID}`)).toBe(true);
    expect(loadToken(session, SID, NOW)).toBe(TOKEN);
    expect(loadToken(session, SID, NOW + 999)).toBe(TOKEN);
    expect(loadToken(session, SID, NOW + 1000)).toBeNull();
    expect(session.map.has(`keen.seance.${SID}`)).toBe(false);
  });
  it("keeps a demo token in memory only: no storage write at all", () => {
    saveToken(session, SID, TOKEN, NOW + 1000, true);
    expect(session.writes).toEqual([]);
    expect(session.map.size).toBe(0);
    expect(loadToken(session, SID, NOW)).toBe(TOKEN);
    expect(loadToken(session, SID, NOW + 1000)).toBeNull();
  });
  it("never writes a token to localStorage", () => {
    saveToken(session, SID, TOKEN, NOW + 1000, false);
    saveToken(session, OTHER, TOKEN, NOW + 1000, true);
    expect(local.writes).toEqual([]);
  });
  it("tokens are per session", () => {
    saveToken(session, SID, TOKEN, NOW + 1000, false);
    expect(loadToken(session, OTHER, NOW)).toBeNull();
  });
  it("clearToken removes both kinds", () => {
    saveToken(session, SID, TOKEN, NOW + 1000, false);
    saveToken(session, OTHER, TOKEN, NOW + 1000, true);
    clearToken(session, SID);
    clearToken(session, OTHER);
    expect(loadToken(session, SID, NOW)).toBeNull();
    expect(loadToken(session, OTHER, NOW)).toBeNull();
  });
  it("drops a stored value that does not parse", () => {
    session.map.set(tokenKey(SID), "not json");
    expect(loadToken(session, SID, NOW)).toBeNull();
    session.map.set(tokenKey(SID), JSON.stringify({ token: 5, exp: "x" }));
    expect(loadToken(session, SID, NOW)).toBeNull();
    expect(session.map.size).toBe(0);
  });
  it("falls back to memory when storage throws", () => {
    const broken = { ...session, getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); }, removeItem: () => { throw new Error("denied"); } } as unknown as Storage;
    expect(() => saveToken(broken, SID, TOKEN, NOW + 1000, false)).not.toThrow();
    expect(loadToken(broken, SID, NOW)).toBe(TOKEN);
  });
});
