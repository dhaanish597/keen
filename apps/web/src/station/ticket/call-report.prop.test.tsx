// A toll ticket never carries what was said (calm-accessibility R1.3, safety-privacy Data 3 and 5).
import fc from "fast-check";
import { afterEach, describe, expect } from "vitest";
import { test } from "@fast-check/vitest";
import { cleanup, render } from "@testing-library/react";
import type { Stage } from "@keen/engine";
import { AppProviders } from "../../AppProviders.tsx";
import { createSettingsStore } from "../../settings/settings-store.ts";
import { foldReport, snapshotOf, type CallReport, type Snapshot } from "./call-report.ts";
import { TollTicketCard } from "./TollTicketCard.tsx";
const memory = (): Storage => {
  const data = new Map<string, string>();
  return { get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null, key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => void data.delete(k), setItem: (k, v) => void data.set(k, v) };
};
afterEach(cleanup);
const stage = fc.constantFrom<Stage>(0, 1, 2, 3, 4, 5);
const snapshot: fc.Arbitrary<Snapshot> = fc.record({
  live: fc.boolean(), stage, cutInSpoken: fc.boolean(), notified: fc.boolean(), joined: fc.boolean(), now: fc.integer({ min: 0, max: 10_000_000 }),
});
// Caller lines as they would sit in the session: a marker no UI string contains, then anything (digits, Devanagari, Tamil).
const callerLine = fc.tuple(fc.constantFrom("§ZX§", "§QJ§"), fc.string({ minLength: 1, maxLength: 60 }), fc.constantFrom("", "० १ २ ३ ४ ५ ६ ७", "௧௨௩௪௫௬௭", "OTP 482913", "आपका खाता")).map((p) => p.join(" "));
function runCall(snaps: readonly Snapshot[]): CallReport | null {
  return snaps.reduce<CallReport | null>((report, s) => foldReport(report, s), null);
}
describe("toll ticket privacy (P27-style, R1.3)", () => {
  test.prop([fc.array(snapshot, { maxLength: 30 }), fc.array(callerLine, { minLength: 1, maxLength: 6 }), fc.constantFrom("en", "hi", "ta")], { numRuns: 100 })(
    "no caller text reaches the report or the rendered ticket, whatever the call said", (snaps, lines, lang) => {
      // The lines sit in the view's transcript while the report is folded; snapshotOf is the only reader of the station.
      const station = { displayedStage: 3 as Stage, cutIn: { status: "spoken" as const, waitUntil: null, line: null }, notified: false, joined: false, transcript: lines };
      expect(JSON.stringify(snapshotOf("listening", station, 1))).not.toContain("§");
      const report = runCall([...snaps, { live: false, stage: 0, cutInSpoken: false, notified: false, joined: false, now: 10_000_001 }]);
      expect(JSON.stringify(report)).not.toContain("§");
      if (report === null) return;
      const store = createSettingsStore(memory());
      store.update({ lang: lang as "en" | "hi" | "ta" });
      const view = render(<AppProviders store={store}><TollTicketCard report={report} onDone={() => undefined} /></AppProviders>);
      const text = view.container.textContent ?? "";
      for (const line of lines) expect(text).not.toContain(line);
      expect(text).not.toContain("§");
      view.unmount();
    },
  );
  test.prop([fc.array(snapshot, { minLength: 1, maxLength: 40 })], { numRuns: 200 })(
    "within a call the stage and every fact only grow, and the end is never before the start", (snaps) => {
      let report: CallReport | null = null;
      for (const s of snaps) {
        const next = foldReport(report, s);
        if (report !== null && report.endedAt === null && next !== null && next.startedAt === report.startedAt) {
          expect(next.maxStage).toBeGreaterThanOrEqual(report.maxStage);
          expect(!report.alerted || next.alerted).toBe(true);
          expect(!report.joined || next.joined).toBe(true);
          expect(!report.keenSpoke || next.keenSpoke).toBe(true);
        }
        if (next?.endedAt != null) expect(next.endedAt).toBeGreaterThanOrEqual(next.startedAt);
        report = next;
      }
    },
  );
});
