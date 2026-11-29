import { describe, expect, it } from "vitest";
import { resolveRoute } from "./routes.ts";

describe("resolveRoute", () => {
  it.each([
    ["/", "station"],
    ["/setup", "setup"],
    ["/setup/", "setup"],
    ["/spike", "spike"],
    ["/nowhere", "station"],
    ["", "station"],
  ] as const)("maps %s to %s", (path, route) => {
    expect(resolveRoute(path)).toBe(route);
  });
});
