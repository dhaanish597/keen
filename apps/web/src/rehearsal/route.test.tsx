import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App.tsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.pushState({}, "", "/");
});

describe("the /rehearsal route (replay-graveyard 11.1, 11.4)", () => {
  it("opens with no consent screen, labels itself a practice call, and asks only for the cached list", async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ ok: true, tombstones: [], nextCursor: null }), { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    window.history.pushState({}, "", "/rehearsal");
    render(<App />);
    expect((await screen.findByRole("button", { name: "Start the practice call" })).tagName).toBe("BUTTON");
    expect(screen.getByText("Practice call. Not real.")).toBeDefined();
    expect(screen.queryByText(/Before Keen listens/)).toBeNull();
    expect(fetchSpy.mock.calls.map((call) => String((call as unknown[])[0]))).toEqual(["/api/graveyard"]);
  });
});
