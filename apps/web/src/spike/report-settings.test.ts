import { describe, expect, it } from "vitest";
import { EMPTY_CHECKLIST } from "./checklist.ts";
import { INITIAL_VIEW } from "./events.ts";
import { settingsLines } from "./report-settings.ts";

describe("settingsLines", () => {
  it("states the pause setting and the ticked items", () => {
    const lines = settingsLines({
      lang: "hi-IN",
      pauseWhileSpeaking: false,
      voiceUsed: null,
      view: { ...INITIAL_VIEW, restarts: 4 },
      wakeLock: "held",
      secureContext: true,
      recognitionSupported: true,
      checklist: { ...EMPTY_CHECKLIST, fiveMinutes: true },
    });
    expect(lines).toContain("Pause recognition while speaking: OFF");
    expect(lines).toContain("Auto-restarts: 4");
    expect(lines).toContain("[x] Ran 5 minutes with auto-restart");
    expect(lines).toContain("[ ] Self-echo with pause ON: none");
  });
});
