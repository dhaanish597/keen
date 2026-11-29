import type { PrivateStore } from "./store.ts";

/**
 * The behaviour every PrivateStore must show. It returns the list of broken expectations, so it
 * runs unchanged in Vitest (memory store, fake IndexedDB) and in a real browser under Playwright.
 */
export async function checkStoreContract(store: PrivateStore): Promise<readonly string[]> {
  const problems: string[] = [];
  const expectThat = (ok: boolean, what: string): void => void (ok || problems.push(what));
  expectThat((await store.getVoice("family.keen")) === null, "a new store has no voice");
  const initial = await store.getSecret();
  expectThat(!initial.has && initial.word === null, "a new store has no secret");

  const bytes = new Blob(["fake clip bytes"], { type: "audio/webm" });
  await store.putVoice("family.keen", bytes, { durationMs: 3_000 });
  const back = await store.getVoice("family.keen");
  expectThat(back !== null && (await back.text()) === "fake clip bytes", "a stored clip reads back with its bytes");
  await store.putVoice("family.keen", new Blob(["second"], { type: "audio/webm" }));
  expectThat((await (await store.getVoice("family.keen"))?.text()) === "second", "a second put replaces the clip");
  await store.deleteVoice("family.keen");
  expectThat((await store.getVoice("family.keen")) === null, "a deleted clip is gone");
  await store.deleteVoice("family.keen");

  await store.putSecret({ has: true, word: "neelam" });
  const secret = await store.getSecret();
  expectThat(secret.has && secret.word === "neelam", "a stored word reads back");
  await store.putSecret({ has: true, word: null });
  const hidden = await store.getSecret();
  expectThat(hidden.has && hidden.word === null, "has:true with no word is kept as is");
  await store.putSecret({ has: false, word: null });
  expectThat(!(await store.getSecret()).has, "the secret can be cleared");
  return problems;
}
