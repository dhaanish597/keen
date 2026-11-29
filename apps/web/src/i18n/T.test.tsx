import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
afterEach(cleanup);
import { I18nProvider } from "./I18nProvider.tsx";
import { T } from "./T.tsx";
import type { Bundle } from "./t.ts";
const bundle: Bundle = { en: { hello: "Hello {name}", only_en: "Only English" }, hi: { hello: "नमस्ते {name}" }, ta: {} };
const pending = new Set(["hi.hello"]);
const show = (lang: "en" | "hi" | "ta", showPending: boolean, k: string) =>
  render(<I18nProvider lang={lang} bundle={bundle} pending={pending} showPending={showPending}><p data-testid="p"><T k={k} params={{ name: "Asha" }} /></p></I18nProvider>);
describe("T (R8.3)", () => {
  it("renders the chosen language with no lang attribute of its own", () => {
    show("hi", true, "hello");
    expect(screen.getByTestId("p").textContent).toBe("नमस्ते Asha");
    expect(screen.getByTestId("p").querySelector("[lang]")).toBeNull();
  });
  it("marks fallback English with lang en: a pending value hidden in the demo build, and a key with no translation", () => {
    show("hi", false, "hello");
    expect(screen.getByText("Hello Asha").getAttribute("lang")).toBe("en");
  });
  it("marks an English key shown in Tamil", () => {
    show("ta", true, "only_en");
    expect(screen.getByText("Only English").getAttribute("lang")).toBe("en");
  });
  it("adds nothing in English", () => {
    show("en", false, "hello");
    expect(screen.getByTestId("p").querySelector("[lang]")).toBeNull();
  });
});
