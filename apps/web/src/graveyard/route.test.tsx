import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App.tsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.pushState({}, "", "/");
});

describe("the /graveyard route (replay-graveyard 10.3)", () => {
  it("opens with no consent screen, no login and no setup, and asks only for the list", async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ ok: true, tombstones: [], nextCursor: null }), { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    window.history.pushState({}, "", "/graveyard");
    render(<App />);
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("Scripts Keen has caught");
    expect(screen.queryByText(/Before Keen listens/)).toBeNull();
    expect(fetchSpy.mock.calls.map((call) => String((call as unknown[])[0]))).toEqual(["/api/graveyard"]);
  });
});
