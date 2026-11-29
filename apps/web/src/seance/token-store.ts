// A séance token is held only as long as its call (seance-view R1.2, R1.3). A live token is kept in
// sessionStorage so a reload keeps the page. A demo token, and a live token when storage refuses,
// stay in memory. Nothing here ever touches localStorage.
import { z } from "zod";
type Held = Readonly<{ token: string; exp: number }>;
const HeldSchema = z.object({ token: z.string().min(1).max(200), exp: z.int().nonnegative() }).strict();
const demo = new Map<string, Held>();
const fallback = new Map<string, Held>();
export const tokenKey = (sessionId: string): string => `keen.seance.${sessionId}`;
export function resetDemoTokens(): void {
  demo.clear();
  fallback.clear();
}
export function saveToken(storage: Storage, sessionId: string, token: string, exp: number, isDemo: boolean): void {
  const held: Held = { token, exp };
  if (isDemo) {
    demo.set(sessionId, held);
    return;
  }
  try {
    storage.setItem(tokenKey(sessionId), JSON.stringify(held));
    fallback.delete(sessionId);
  } catch {
    fallback.set(sessionId, held);
  }
}
function fromMemory(map: Map<string, Held>, sessionId: string, now: number): string | null {
  const held = map.get(sessionId);
  if (held === undefined) return null;
  if (now < held.exp) return held.token;
  map.delete(sessionId);
  return null;
}
function fromStorage(storage: Storage, sessionId: string, now: number): string | null {
  try {
    const raw = storage.getItem(tokenKey(sessionId));
    if (raw === null) return null;
    const parsed = HeldSchema.safeParse(JSON.parse(raw));
    if (parsed.success && now < parsed.data.exp) return parsed.data.token;
    storage.removeItem(tokenKey(sessionId));
  } catch {
    try { storage.removeItem(tokenKey(sessionId)); } catch { /* storage is unusable: nothing to clear */ }
  }
  return null;
}
/** The token for this call while it is still valid, otherwise null. */
export function loadToken(storage: Storage, sessionId: string, now: number): string | null {
  return fromMemory(demo, sessionId, now) ?? fromMemory(fallback, sessionId, now) ?? fromStorage(storage, sessionId, now);
}
export function clearToken(storage: Storage, sessionId: string): void {
  demo.delete(sessionId);
  fallback.delete(sessionId);
  try { storage.removeItem(tokenKey(sessionId)); } catch { /* nothing to clear */ }
}
