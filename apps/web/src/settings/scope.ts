// Two settings scopes (design: "Two settings scopes", R8.5). The judge path opens the demo séance in
// a second tab of the same browser: with one key, a language change there would reach the station.
export type SettingsScope = "station" | "viewer";
/** Routes a family member or visitor uses. index.html's boot script uses the same pattern (boot.test.ts). */
export const VIEWER_PATH = /^\/(seance|graveyard|lab|rehearsal|pair)(\/|$)/;
export function scopeForPath(pathname: string): SettingsScope {
  return VIEWER_PATH.test(pathname) ? "viewer" : "station";
}
