import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { ScopeProvider } from "./ScopeProvider.tsx";
import { useSettings } from "./SettingsProvider.tsx";
import { SETTINGS_KEY } from "./settings-store.ts";
import { VIEWER_KEY } from "./viewer-store.ts";
function Probe() {
  const { settings, update } = useSettings();
  return <button type="button" onClick={() => update({ calm: true })}>calm:{String(settings.calm)}</button>;
}
beforeEach(() => window.localStorage.clear());
describe("ScopeProvider", () => {
  it("gives the séance, Graveyard, /lab, Rehearsal and pair routes the viewer scope", () => {
    for (const path of ["/seance/x", "/graveyard", "/lab", "/rehearsal", "/pair"]) {
      window.localStorage.clear();
      const { unmount } = render(<ScopeProvider pathname={path}><Probe /></ScopeProvider>);
      screen.getByRole("button").click();
      expect(window.localStorage.getItem(VIEWER_KEY), path).not.toBeNull();
      expect(window.localStorage.getItem(SETTINGS_KEY), path).toBeNull();
      unmount();
    }
  });
  it("gives the station, setup and Replay the station scope", () => {
    for (const path of ["/", "/setup", "/replay"]) {
      window.localStorage.clear();
      const { unmount } = render(<ScopeProvider pathname={path}><Probe /></ScopeProvider>);
      screen.getByRole("button").click();
      expect(window.localStorage.getItem(SETTINGS_KEY), path).not.toBeNull();
      expect(window.localStorage.getItem(VIEWER_KEY), path).toBeNull();
      unmount();
    }
  });
});
