import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { App } from "./App.tsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.pushState({}, "", "/");
});

describe("App shell", () => {
  it("shows the product name and the exchange status once health resolves", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true, version: "0.0.0" }))),
    );
    render(<App />);
    expect(screen.getByRole("heading", { name: "Keen" })).toBeDefined();
    expect(await screen.findByText("Exchange online (v0.0.0)")).toBeDefined();
  });

  it("shows the hidden spike page only at /spike", async () => {
    window.history.pushState({}, "", "/spike");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Keen listening spike" })).toBeDefined();
  });
});
