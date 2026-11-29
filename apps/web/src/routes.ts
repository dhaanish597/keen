export type Route = "station" | "setup" | "spike";

/** Minimal path switch until a router exists. /spike is hidden and not linked anywhere. */
export function resolveRoute(pathname: string): Route {
  const path = pathname.replace(/\/+$/, "");
  if (path === "/setup") return "setup";
  if (path === "/spike") return "spike";
  return "station";
}
