import { describe, expect, it } from "vitest";
import { resolveRoute } from "./routes.ts";

describe("resolveRoute", () => {
  it.each([
    ["/", "station"],
    ["/setup", "setup"],
    ["/setup/", "setup"],
    ["/settings", "settings"],
    ["/settings/", "settings"],
    ["/settingsx", "station"],
    ["/spike", "spike"],
    ["/pair", "pair"],
    ["/pair/", "pair"],
    ["/graveyard", "graveyard"],
    ["/graveyard/", "graveyard"],
    ["/graveyards", "station"],
    ["/rehearsal", "rehearsal"],
    ["/rehearsal/", "rehearsal"],
    ["/rehearsals", "station"],
    ["/replay", "replay"],
    ["/replay/", "replay"],
    ["/replays", "station"],
    ["/lab", "lab"],
    ["/lab/", "lab"],
    ["/labs", "station"],
    ["/seance", "seance"],
    ["/seance/", "seance"],
    ["/seance/abcdefghijklmnop", "seance"],
    ["/seancex", "station"],
    ["/pairing", "station"],
    ["/nowhere", "station"],
    ["", "station"],
  ] as const)("maps %s to %s", (path, route) => {
    expect(resolveRoute(path)).toBe(route);
  });
});
