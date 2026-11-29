import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  SettingsSchema,
  applyForWhom,
  createSettingsStore,
  parseSettings,
} from "./settings-store.ts";

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}
const valid = { consent: { version: 1, at: "2026-11-29T10:00:00.000Z" }, lang: "hi", forParent: true, calm: true, sound: "calm" };

describe("SettingsSchema", () => {
  it("accepts a full valid object and the defaults", () => {
    expect(SettingsSchema.parse(valid).lang).toBe("hi");
    expect(SettingsSchema.parse(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
  });
  it("rejects unknown fields, bad enums and a non-integer consent version", () => {
    expect(SettingsSchema.safeParse({ ...valid, extra: 1 }).success).toBe(false);
    expect(SettingsSchema.safeParse({ ...valid, sound: "loud" }).success).toBe(false);
    expect(SettingsSchema.safeParse({ ...valid, lang: "fr" }).success).toBe(false);
    expect(SettingsSchema.safeParse({ ...valid, consent: { version: 1.5, at: "x" } }).success).toBe(false);
  });
});

describe("parseSettings", () => {
  it("returns the defaults for null, broken JSON and a wrong shape", () => {
    expect(parseSettings(null)).toEqual({ settings: DEFAULT_SETTINGS, reset: false });
    expect(parseSettings("{nope")).toEqual({ settings: DEFAULT_SETTINGS, reset: true });
    expect(parseSettings(JSON.stringify({ lang: "en" }))).toEqual({ settings: DEFAULT_SETTINGS, reset: true });
  });
  it("returns stored settings untouched", () => {
    expect(parseSettings(JSON.stringify(valid))).toEqual({ settings: valid, reset: false });
  });
  it("asks for consent again after a reset (consent is null in the defaults)", () => {
    expect(parseSettings("[]").settings.consent).toBeNull();
  });
});

describe("applyForWhom", () => {
  it("a parent gets calm mode on and Sound Calm", () => {
    expect(applyForWhom(DEFAULT_SETTINGS, true)).toMatchObject({ forParent: true, calm: true, sound: "calm" });
  });
  it("me gets calm mode off and Sound Full, without changing other fields", () => {
    const next = applyForWhom({ ...DEFAULT_SETTINGS, lang: "ta", calm: true, sound: "calm", forParent: true }, false);
    expect(next).toMatchObject({ forParent: false, calm: false, sound: "full", lang: "ta" });
  });
  it("does not mutate its input", () => {
    const before = { ...DEFAULT_SETTINGS };
    applyForWhom(before, true);
    expect(before).toEqual(DEFAULT_SETTINGS);
  });
});

describe("createSettingsStore", () => {
  it("replaces a corrupt stored value with the defaults and writes them back", () => {
    const storage = memoryStorage({ [SETTINGS_KEY]: "{nope" });
    const store = createSettingsStore(storage);
    expect(store.get()).toEqual(DEFAULT_SETTINGS);
    expect(JSON.parse(storage.getItem(SETTINGS_KEY) ?? "null")).toEqual(DEFAULT_SETTINGS);
  });
  it("update merges a patch, persists it and notifies subscribers", () => {
    const storage = memoryStorage();
    const store = createSettingsStore(storage);
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    store.update({ lang: "hi" });
    expect(store.get().lang).toBe("hi");
    expect(JSON.parse(storage.getItem(SETTINGS_KEY) ?? "{}").lang).toBe("hi");
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    store.update({ lang: "ta" });
    expect(listener).toHaveBeenCalledTimes(1);
  });
  it("get returns the same object until something changes", () => {
    const store = createSettingsStore(memoryStorage());
    expect(store.get()).toBe(store.get());
  });
  it("keeps working in memory when storage throws", () => {
    const broken = { ...memoryStorage(), setItem: () => { throw new Error("quota"); }, getItem: () => { throw new Error("denied"); } } as Storage;
    const store = createSettingsStore(broken);
    store.update({ calm: true });
    expect(store.get().calm).toBe(true);
  });
  it("update ignores a patch that would break the schema", () => {
    const store = createSettingsStore(memoryStorage());
    store.update({ sound: "loud" as never });
    expect(store.get().sound).toBe(DEFAULT_SETTINGS.sound);
  });
});
