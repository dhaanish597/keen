import { describe, expect, it } from "vitest";
import { checkAdmin } from "../../src/graveyard/admin-auth.ts";
import { fc, test } from "../../../../packages/engine/test/ai/fc.ts";

const SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("checkAdmin (replay-graveyard 9.1, 9.2)", () => {
  it("is ok for the exact bearer token", async () => {
    expect(await checkAdmin(`Bearer ${SECRET}`, SECRET)).toBe("ok");
  });
  it("is unauthorized for no header, an empty header and a non-bearer scheme", async () => {
    for (const header of [undefined, "", "Bearer", "Bearer ", `Basic ${SECRET}`, SECRET, `bearer ${SECRET}`, `Bearer  ${SECRET}`, `Bearer ${SECRET} `]) {
      expect(await checkAdmin(header, SECRET), String(header)).toBe("unauthorized");
    }
  });
  it("is unauthorized for a prefix, an extension, one changed character and a different case", async () => {
    const flipped = `${SECRET.slice(0, -1)}${SECRET.endsWith("0") ? "1" : "0"}`;
    for (const token of [SECRET.slice(0, -1), `${SECRET}0`, flipped, SECRET.toUpperCase(), "x"]) {
      expect(await checkAdmin(`Bearer ${token}`, SECRET), token).toBe("unauthorized");
    }
  });
  it("is unconfigured when the secret is missing, empty or too short, whatever the header says", async () => {
    for (const secret of [undefined, "", "short"]) {
      expect(await checkAdmin(`Bearer ${secret ?? ""}`, secret)).toBe("unconfigured");
      expect(await checkAdmin(undefined, secret)).toBe("unconfigured");
    }
  });
  it("never lets an empty bearer match an empty secret", async () => {
    expect(await checkAdmin("Bearer ", "")).toBe("unconfigured");
  });
  test.prop([fc.string({ maxLength: 80 })], { numRuns: 300 })("any other string is unauthorized", async (token) => {
    fc.pre(token !== SECRET);
    expect(await checkAdmin(`Bearer ${token}`, SECRET)).toBe("unauthorized");
  });
});
