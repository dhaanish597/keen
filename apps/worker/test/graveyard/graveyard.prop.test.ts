// P43 (route part) and P44, with fast-check through the engine's re-export (see test/ai/fc.ts).
import { EXPLANATION_KEYS, FAMILY_OR_UNKNOWN, GraveyardPageSchema } from "@keen/engine";
import { describe, expect } from "vitest";
import { fc, test } from "../../../../packages/engine/test/ai/fc.ts";
import { ADMIN, ENV, type Fixture, body, listPublic, makeFixture, stationToken, submit } from "./helpers.ts";

const RUNS = { numRuns: 120 };
const MARK = "\u27e6";
const marker = fc.stringMatching(/^[A-Za-z0-9\u0900-\u097f\u0b80-\u0bff ]{4,16}$/).map((m) => `${MARK}${m}\u27e7`);
// Valid fields, plus values that break each field in a different way.
const field = (valid: fc.Arbitrary<unknown>): fc.Arbitrary<unknown> => fc.oneof({ weight: 3, arbitrary: valid }, { weight: 1, arbitrary: marker }, { weight: 1, arbitrary: fc.anything() });
const arbitraryBody: fc.Arbitrary<unknown> = fc.oneof(
  fc.record({
    family: field(fc.constantFrom(...FAMILY_OR_UNKNOWN)),
    maxStage: field(fc.constantFrom(3, 4, 5)),
    trail: field(fc.subarray([1, 2, 3, 4, 5], { minLength: 1 })),
    explanation: field(fc.subarray([...EXPLANATION_KEYS], { minLength: 1, maxLength: 3 })),
    lang: field(fc.constantFrom("en", "hi", "ta")),
    day: field(fc.constant("2026-11-29")),
    source: field(fc.constantFrom("live", "replay")),
  }, { requiredKeys: [] }),
  fc.record({ ...Object.fromEntries(Object.keys(body()).map((k) => [k, fc.constant(body()[k])])), extra: marker }),
  fc.json().map((text) => JSON.parse(text) as unknown),
);

type Stored = Record<string, unknown>;
const CLOSED = {
  families: new Set<string>(FAMILY_OR_UNKNOWN), keys: new Set<string>(EXPLANATION_KEYS),
  langs: new Set(["en", "hi", "ta"]), sources: new Set(["live", "replay"]),
};
function closedSetViolations(row: Stored): string[] {
  const out: string[] = [];
  if (!CLOSED.families.has(String(row["family"]))) out.push("family");
  if (!/^[3-5]$/.test(String(row["max_stage"]))) out.push("max_stage");
  if (!/^[1-5](,[1-5]){0,4}$/.test(String(row["trail"]))) out.push("trail");
  const keys: unknown = JSON.parse(String(row["explanation"]));
  if (!Array.isArray(keys) || keys.length === 0 || !keys.every((k) => CLOSED.keys.has(String(k)))) out.push("explanation");
  if (!CLOSED.langs.has(String(row["lang"]))) out.push("lang");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(row["day"]))) out.push("day");
  if (!CLOSED.sources.has(String(row["source"]))) out.push("source");
  return out;
}

describe("P43 · R7.2 R8.1 R8.2 no caller text reaches a stored tombstone (route part)", () => {
  test.prop([fc.array(arbitraryBody, { minLength: 1, maxLength: 12 })], RUNS)(
    "P43 a row is stored only for a body that passes the schema, and every column is in its closed set",
    async (bodies) => {
      const fx = await makeFixture();
      let created = 0;
      for (const [i, payload] of bodies.entries()) {
        const res = await submit(fx, await stationToken(), payload, { "cf-connecting-ip": `198.51.100.${i}` });
        if (res.status === 201) created += 1;
        else expect([400, 429]).toContain(res.status);
      }
      const rows = fx.raw.prepare("SELECT * FROM tombstones").all() as Stored[];
      expect(rows).toHaveLength(created);
      for (const row of rows) expect(closedSetViolations(row), JSON.stringify(row)).toEqual([]);
      expect(JSON.stringify(rows)).not.toContain(MARK);
    },
  );
});

// --- P44 -------------------------------------------------------------------------------------
type Variant = "right" | "none" | "empty" | "prefix" | "extension" | "changed" | "case" | "scheme";
const VARIANTS: readonly Variant[] = ["right", "none", "empty", "prefix", "extension", "changed", "case", "scheme"];
function tokenHeader(variant: Variant): string | null {
  switch (variant) {
    case "right": return ADMIN;
    case "none": return null;
    case "empty": return "";
    case "prefix": return ADMIN.slice(0, -1);
    case "extension": return `${ADMIN}0`;
    case "changed": return `${ADMIN.slice(0, 5)}${ADMIN[5] === "0" ? "1" : "0"}${ADMIN.slice(6)}`;
    case "case": return ADMIN.toUpperCase();
    case "scheme": return `Token ${ADMIN}`;
  }
}
type Op =
  | { op: "submit" }
  | { op: "list" }
  | { op: "pending"; variant: Variant }
  | { op: "approve"; pick: number; variant: Variant }
  | { op: "reject"; pick: number; variant: Variant };
const variant = fc.constantFrom(...VARIANTS);
const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.constant<Op>({ op: "submit" }),
  fc.constant<Op>({ op: "list" }),
  fc.record({ op: fc.constant("pending" as const), variant }),
  fc.record({ op: fc.constant("approve" as const), pick: fc.nat(30), variant }),
  fc.record({ op: fc.constant("reject" as const), pick: fc.nat(30), variant }),
);

async function adminCall(fx: Fixture, method: "GET" | "POST", path: string, v: Variant, n: number): Promise<Response> {
  const value = tokenHeader(v);
  const headers: Record<string, string> = { "cf-connecting-ip": `192.0.2.${n}` };
  if (value !== null) headers["authorization"] = v === "scheme" ? value : `Bearer ${value}`;
  return Promise.resolve(fx.app.request(path, { method, headers }, ENV));
}

async function publicIds(fx: Fixture): Promise<string[]> {
  const ids: string[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 10; page += 1) {
    const res = await listPublic(fx, cursor === null ? "" : `?cursor=${encodeURIComponent(cursor)}`);
    const parsed = GraveyardPageSchema.parse(await res.json());
    ids.push(...parsed.tombstones.map((t) => t.id));
    cursor = parsed.nextCursor;
    if (cursor === null) break;
  }
  return ids;
}

describe("P44 · R9.1 R10.1 only owner-approved tombstones are public", () => {
  test.prop([fc.array(opArb, { minLength: 1, maxLength: 28 })], RUNS)(
    "P44 the public list equals the rows approved with the right token and not later rejected",
    async (ops) => {
      const fx = await makeFixture();
      const known: string[] = []; // every id ever created, in order
      const model = { pending: new Set<string>(), approved: new Set<string>() };
      let n = 0;
      for (const op of ops) {
        n += 1;
        if (op.op === "submit") {
          const res = await submit(fx, await stationToken(), body(), { "cf-connecting-ip": `198.51.100.${n}` });
          expect(res.status).toBe(201);
          const id = ((await res.json()) as { id: string }).id;
          known.push(id);
          model.pending.add(id);
        } else if (op.op === "list") {
          expect((await listPublic(fx)).status).toBe(200);
        } else if (op.op === "pending") {
          const res = await adminCall(fx, "GET", "/api/graveyard/pending", op.variant, n);
          expect(res.status).toBe(op.variant === "right" ? 200 : 401);
        } else {
          const id = known.length === 0 ? "nothingtoact0" : (known[op.pick % known.length] as string);
          const res = await adminCall(fx, "POST", `/api/graveyard/${id}/${op.op}`, op.variant, n);
          if (op.variant !== "right") expect(res.status).toBe(401);
          else if (op.op === "approve" && model.pending.has(id)) {
            expect(res.status).toBe(200);
            model.pending.delete(id);
            model.approved.add(id);
          } else if (op.op === "reject" && (model.pending.has(id) || model.approved.has(id))) {
            expect(res.status).toBe(200);
            model.pending.delete(id);
            model.approved.delete(id);
          } else expect(res.status).toBe(404);
        }
        expect((await publicIds(fx)).sort()).toEqual([...model.approved].sort());
        const pendingRows = fx.raw.prepare("SELECT id FROM tombstones WHERE status = 'pending'").all() as { id: string }[];
        expect(pendingRows.map((r) => r.id).sort()).toEqual([...model.pending].sort());
      }
    },
  );
});
