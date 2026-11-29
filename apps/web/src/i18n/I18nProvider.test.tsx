import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { I18nProvider, useI18n } from "./I18nProvider.tsx";
import type { Bundle } from "./t.ts";

const BUNDLE: Bundle = {
  en: { "x.hi": "Hello {name}", "x.only": "English only" },
  hi: { "x.hi": "नमस्ते {name}" },
  ta: { "x.hi": "வணக்கம் {name}" },
};
function Probe() {
  const { t, lang } = useI18n();
  return (
    <p>
      {lang}: {t("x.hi", { name: "Amma" })} / {t("x.only")}
    </p>
  );
}
afterEach(cleanup);

describe("I18nProvider", () => {
  it("translates with the chosen language and falls back to English per key", () => {
    render(
      <I18nProvider lang="hi" bundle={BUNDLE} pending={new Set()} showPending>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByText("hi: नमस्ते Amma / English only")).toBeDefined();
  });
  it("hides a pending string when pending strings are not shown", () => {
    render(
      <I18nProvider lang="hi" bundle={BUNDLE} pending={new Set(["hi.x.hi"])} showPending={false}>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByText("hi: Hello Amma / English only")).toBeDefined();
  });
  it("uses the real locale files by default", () => {
    render(
      <I18nProvider lang="en">
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByText(/en: x\.hi \/ x\.only/)).toBeDefined();
  });
  it("outside a provider the hook still works in English", () => {
    render(<Probe />);
    expect(screen.getByText(/en: x\.hi \/ x\.only/)).toBeDefined();
  });
});
