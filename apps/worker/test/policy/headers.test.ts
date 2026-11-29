// ops-hardening R1.7: only a successful answer from a public-60 route may be cached publicly.
import { describe, expect, it } from "vitest";
import { applyApiHeaders } from "../../src/policy/headers.ts";
import { matchPolicy } from "../../src/policy/routes.ts";
const PUBLIC = matchPolicy("GET", "/api/graveyard");
describe("cache rule", () => {
  it("keeps a public cache header on a 200 from a public route", () => {
    const h = new Headers({ "cache-control": "public, max-age=300" });
    applyApiHeaders(h, PUBLIC, 200);
    expect(h.get("cache-control")).toBe("public, max-age=300");
  });
  it.each([400, 404, 429, 500, 503])("never caches a %i from a public route", (status) => {
    const h = new Headers({ "cache-control": "public, max-age=300" });
    applyApiHeaders(h, PUBLIC, status);
    expect(h.get("cache-control")).toBe("no-store");
  });
});
