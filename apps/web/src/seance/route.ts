import { SessionIdSchema } from "@keen/engine";
export type SeanceRoute =
  | Readonly<{ kind: "call"; sessionId: string; token: string | null }>
  | Readonly<{ kind: "standby" }>
  | Readonly<{ kind: "invalid" }>;
const INVALID: SeanceRoute = { kind: "invalid" };
const TOKEN_SHAPE = /^[A-Za-z0-9._-]{1,200}$/;
// Only `#t=<token>` or no fragment. Anything else is an expired-looking link, never guessed at.
function tokenOf(hash: string): string | null | undefined {
  if (hash === "" || hash === "#") return null;
  if (!hash.startsWith("#t=")) return undefined;
  const value = hash.slice(3);
  return TOKEN_SHAPE.test(value) ? value : undefined;
}
/** `/seance/<sessionId>#t=<token>` is one call, `/seance` is standby, anything else is invalid. */
export function parseSeanceRoute(pathname: string, hash: string): SeanceRoute {
  const path = pathname.replace(/\/+$/, "");
  if (path === "/seance") return { kind: "standby" };
  const [, root, id, ...rest] = path.split("/");
  if (root !== "seance" || id === undefined || rest.length > 0) return INVALID;
  const sessionId = SessionIdSchema.safeParse(id);
  const token = tokenOf(hash);
  if (!sessionId.success || token === undefined) return INVALID;
  return { kind: "call", sessionId: sessionId.data, token };
}
export type FragmentWindow = Readonly<{
  history: Readonly<{ state: unknown; replaceState: (state: unknown, unused: string, url: string) => void }>;
  location: Readonly<{ pathname: string; search: string; hash: string }>;
}>;
/** Removes the `#t=…` fragment from the address bar so it is not in history or screenshots (R1.1). */
export function stripTokenFragment(win: FragmentWindow): void {
  if (win.location.hash === "") return;
  win.history.replaceState(win.history.state, "", `${win.location.pathname}${win.location.search}`);
}
