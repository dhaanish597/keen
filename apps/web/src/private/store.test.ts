import { describe, expect, it } from "vitest";
import { checkStoreContract } from "./store-contract.ts";
import { FakeIDBFactory } from "./test/fake-idb.ts";
import {
  PrivateStoreError,
  createMemoryPrivateStore,
  createUnavailablePrivateStore,
  openPrivateStore,
  openPrivateStoreSafe,
  type PrivateStore,
} from "./store.ts";

const clip = (text = "voice") => new Blob([text], { type: "audio/webm" });
const asFactory = (fake: FakeIDBFactory): IDBFactory => fake as unknown as IDBFactory;

describe("private store contract", () => {
  it("the in-memory store meets the contract", async () => {
    expect(await checkStoreContract(createMemoryPrivateStore())).toEqual([]);
  });
  it("the IndexedDB store meets the same contract (against a fake IDBFactory)", async () => {
    const store = await openPrivateStore(asFactory(new FakeIDBFactory()));
    expect(await checkStoreContract(store)).toEqual([]);
  });
});

describe("memory store", () => {
  it("starts with no voice and no secret", async () => {
    const store = createMemoryPrivateStore();
    expect(await store.getVoice("family.keen")).toBeNull();
    expect(await store.getSecret()).toEqual({ has: false, word: null });
  });
  it("two stores do not share data", async () => {
    const a = createMemoryPrivateStore();
    const b = createMemoryPrivateStore();
    await a.putVoice("family.keen", clip());
    expect(await b.getVoice("family.keen")).toBeNull();
  });
  it("rejects a secret that is out of range, or a word without a secret", async () => {
    const store = createMemoryPrivateStore();
    await expect(store.putSecret({ has: true, word: "" })).rejects.toMatchObject({ kind: "failed" });
    await expect(store.putSecret({ has: true, word: "x".repeat(33) })).rejects.toMatchObject({ kind: "failed" });
    await expect(store.putSecret({ has: false, word: "blue" })).rejects.toMatchObject({ kind: "failed" });
    await store.putSecret({ has: true, word: "x".repeat(32) });
    await store.putSecret({ has: true, word: null });
    expect(await store.getSecret()).toEqual({ has: true, word: null });
  });
});

describe("openPrivateStore", () => {
  it("writes the voice and the secret under their own records, and nothing else", async () => {
    const fake = new FakeIDBFactory();
    const store = await openPrivateStore(asFactory(fake));
    await store.putVoice("family.keen", clip("abc"), { durationMs: 4_000 });
    await store.putSecret({ has: true, word: "blue" });
    expect(Object.keys(fake.dump()).sort()).toEqual(["secret", "voice/family.keen"]);
    expect(fake.dump()["voice/family.keen"]).toMatchObject({ mime: "audio/webm", durationMs: 4_000 });
    expect(fake.dump()["secret"]).toEqual({ has: true, word: "blue" });
  });
  it("reads a clip back with the same bytes and type", async () => {
    const store = await openPrivateStore(asFactory(new FakeIDBFactory()));
    await store.putVoice("family.keen", clip("hello"));
    const back = await store.getVoice("family.keen");
    expect(back?.type).toBe("audio/webm");
    expect(await back?.text()).toBe("hello");
  });
  it("treats a damaged voice record as absent instead of throwing", async () => {
    const fake = new FakeIDBFactory();
    const store = await openPrivateStore(asFactory(fake));
    await store.putVoice("family.keen", clip());
    (fake as unknown as { db: { stores: Map<string, Map<string, unknown>> } }).db.stores.get("private")?.set("voice/family.keen", { nope: 1 });
    expect(await store.getVoice("family.keen")).toBeNull();
  });
  it("reports a damaged secret record as an error, never as no secret (bugfix-secret-word-mask: fail closed)", async () => {
    const fake = new FakeIDBFactory();
    const store = await openPrivateStore(asFactory(fake));
    await store.putSecret({ has: true, word: "blue" });
    (fake as unknown as { db: { stores: Map<string, Map<string, unknown>> } }).db.stores.get("private")?.set("secret", "junk");
    await expect(store.getSecret()).rejects.toMatchObject({ name: "PrivateStoreError", kind: "failed" });
  });
  it("keeps up to three spellings in the one secret record", async () => {
    const fake = new FakeIDBFactory();
    const store = await openPrivateStore(asFactory(fake));
    await store.putSecret({ has: true, word: "neelam", hindi: "नीलम", tamil: "நீலம்" });
    expect(Object.keys(fake.dump())).toEqual(["secret"]);
    expect(await store.getSecret()).toEqual({ has: true, word: "neelam", hindi: "नीलम", tamil: "நீலம்" });
    await expect(store.putSecret({ has: true, word: "neelam", hindi: "x".repeat(33) })).rejects.toMatchObject({ kind: "failed" });
  });
  it("reads a record written before the extra spellings existed, unchanged", async () => {
    const fake = new FakeIDBFactory();
    const store = await openPrivateStore(asFactory(fake));
    (fake as unknown as { db: { stores: Map<string, Map<string, unknown>> } }).db.stores.get("private")?.set("secret", { has: true, word: "neelam" });
    expect(await store.getSecret()).toEqual({ has: true, word: "neelam" });
    expect(await store.getSecret()).not.toHaveProperty("hindi");
  });
  it("reports a full disk as kind quota and any other write failure as failed", async () => {
    const fake = new FakeIDBFactory();
    const store = await openPrivateStore(asFactory(fake));
    fake.failures.put = new DOMException("full", "QuotaExceededError");
    await expect(store.putVoice("family.keen", clip())).rejects.toMatchObject({ name: "PrivateStoreError", kind: "quota" });
    fake.failures.put = new DOMException("nope", "UnknownError");
    await expect(store.putSecret({ has: true, word: "a" })).rejects.toMatchObject({ kind: "failed" });
  });
  it("reports a read failure as failed", async () => {
    const fake = new FakeIDBFactory();
    const store = await openPrivateStore(asFactory(fake));
    fake.failures.get = new DOMException("bad", "UnknownError");
    await expect(store.getVoice("family.keen")).rejects.toBeInstanceOf(PrivateStoreError);
  });
  it("reports an open failure (private mode) as unavailable", async () => {
    const fake = new FakeIDBFactory();
    fake.failures.open = new DOMException("denied", "SecurityError");
    await expect(openPrivateStore(asFactory(fake))).rejects.toMatchObject({ kind: "unavailable" });
  });
});

describe("openPrivateStoreSafe", () => {
  it("returns the real store when IndexedDB works", async () => {
    const result = await openPrivateStoreSafe(asFactory(new FakeIDBFactory()));
    expect(result.available).toBe(true);
  });
  it("falls back to a store with no voice and no word when IndexedDB is missing or refuses", async () => {
    const fake = new FakeIDBFactory();
    fake.failures.open = new DOMException("denied", "SecurityError");
    for (const idb of [undefined, asFactory(fake)]) {
      const result = await openPrivateStoreSafe(idb);
      expect(result.available).toBe(false);
      expect(await result.store.getVoice("family.keen")).toBeNull();
      expect(await result.store.getSecret()).toEqual({ has: false, word: null });
      await expect(result.store.putVoice("family.keen", clip())).rejects.toMatchObject({ kind: "unavailable" });
      await expect(result.store.putSecret({ has: true, word: "a" })).rejects.toMatchObject({ kind: "unavailable" });
    }
  });
  it("the unavailable store lets deletes pass quietly", async () => {
    const store: PrivateStore = createUnavailablePrivateStore();
    await expect(store.deleteVoice("family.keen")).resolves.toBeUndefined();
  });
});
