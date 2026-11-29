// Smoke test: the script tests run under Vitest 4 and can load zod 4.
import { describe, expect, test } from "vitest";
import { z } from "zod";

describe("scripts toolchain", () => {
  test("zod parses a value", () => {
    expect(z.int().parse(3)).toBe(3);
  });
});
