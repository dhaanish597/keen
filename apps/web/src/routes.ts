export type Route = "station" | "setup" | "settings" | "spike" | "seance" | "pair" | "graveyard" | "rehearsal" | "lab" | "replay";

/** Minimal path switch until a router exists. /spike is hidden and not linked anywhere. */
export function resolveRoute(pathname: string): Route {
  const path = pathname.replace(/\/+$/, "");
  if (path === "/setup") return "setup";
  if (path === "/settings") return "settings";
  if (path === "/spike") return "spike";
  if (path === "/pair") return "pair";
  if (path === "/graveyard") return "graveyard";
  if (path === "/rehearsal") return "rehearsal";
  if (path === "/replay") return "replay";
  if (path === "/lab") return "lab";
  if (path === "/seance" || path.startsWith("/seance/")) return "seance";
  return "station";
}
