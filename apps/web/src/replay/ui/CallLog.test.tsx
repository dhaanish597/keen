import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import { DEMO_SCRIPTS } from "../scripts.ts";
import { CallLog } from "./CallLog.tsx";
afterEach(cleanup);
const script = DEMO_SCRIPTS.scripts[0] ?? (() => { throw new Error("no demo script"); })();
const show = (count: number, underline: boolean) =>
  render(<I18nProvider lang="en" showPending><CallLog script={script} underline={underline} turns={script.turns.slice(0, count).map((turn, index) => ({ index, speaker: turn.speaker, text: turn.text }))} /></I18nProvider>);
describe("CallLog as a telegram tape", () => {
  it("shows one strip per turn with the time in the call in mono", () => {
    const { container } = show(2, false);
    const strips = container.querySelectorAll("li.telegram");
    expect(strips).toHaveLength(2);
    expect(strips[0]?.textContent).toContain("0:00");
    expect(strips[1]?.textContent).toContain("0:07");
    expect(strips[1]?.getAttribute("data-speaker")).toBe("user");
  });
  it("underlines a pushing phrase in a caller line only from stage 4", () => {
    const urgent = script.turns.findIndex((turn) => turn.speaker === "caller" && /minutes|immediately|now|hour/i.test(turn.text));
    const turns = script.turns.map((turn, index) => ({ index, speaker: turn.speaker, text: turn.text }));
    const plain = render(<I18nProvider lang="en" showPending><CallLog script={script} underline={false} turns={turns} /></I18nProvider>);
    expect(plain.container.querySelector("mark")).toBeNull();
    cleanup();
    const marked = render(<I18nProvider lang="en" showPending><CallLog script={script} underline turns={turns} /></I18nProvider>);
    expect(urgent).toBeGreaterThanOrEqual(0);
    expect(marked.container.querySelector("mark.replay-pressure")).not.toBeNull();
  });
});
