import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { App } from "../App.tsx";
import { createSettingsStore } from "../settings/settings-store.ts";
import { browserLang } from "./consent.ts";
const memory = (): Storage => {
  const data = new Map<string, string>();
  return { get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null, key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => void data.delete(k), setItem: (k, v) => void data.set(k, v) };
};
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("consent language (D52)", () => {
  it("picks the first language we speak from the browser's list, else English", () => {
    expect(browserLang(["ta-IN", "en"])).toBe("ta");
    expect(browserLang(["fr", "hi"])).toBe("hi");
    expect(browserLang(["fr", "de"])).toBe("en");
    expect(browserLang([])).toBe("en");
  });
  it("opens in the browser's language and offers en, hi and ta before consent", () => {
    vi.stubGlobal("navigator", { ...navigator, languages: ["hi-IN"], language: "hi-IN" });
    render(<App store={createSettingsStore(memory())} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Keen के सुनने से पहले");
    const group = screen.getByRole("group", { name: /भाषा|Language/ });
    expect(group.querySelectorAll("button")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Before Keen listens");
  });
  it("does not change the language of someone who already agreed", () => {
    vi.stubGlobal("navigator", { ...navigator, languages: ["hi-IN"], language: "hi-IN" });
    const store = createSettingsStore(memory());
    store.update({ consent: { version: 1, at: "2026-11-29T00:00:00.000Z" }, lang: "en" });
    render(<App store={store} />);
    expect(store.get().lang).toBe("en");
  });
});
