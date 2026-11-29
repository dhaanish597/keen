import { describe, expect, it } from "vitest";
import { LOCALES } from "@keen/engine/switchboard";
import { callbackDataFor, renderTaar } from "../../../src/telegram/taar.ts";
import { t } from "../../../src/telegram/strings.ts";
const input = { nickname: "Amma", stage: 3 as const, lang: "en" as const, seanceUrl: "https://keen.example/seance/sess-aaaaaaaaaaa#t=tok", callbackData: "Hsess-aaaaaaaaaaaguardian0001" };
const buttons = (r: ReturnType<typeof renderTaar>) => r.reply_markup.inline_keyboard.flat();
describe("renderTaar (R11.1 to R11.4)", () => {
  it("renders the English example in capitals, like a telegram", () => {
    expect(renderTaar(input).text).toBe("TAAR. AMMA. STAGE 3 TOLD TO KEEP IT SECRET. JOIN NOW STOP");
  });
  it("uses the pressure label at stage 4 and the keen variant at stage 5", () => {
    expect(renderTaar({ ...input, stage: 4 }).text).toBe("TAAR. AMMA. STAGE 4 PUSHED TO ACT FAST. JOIN NOW STOP");
    expect(renderTaar({ ...input, stage: 5 }).text).toBe("KEEN. AMMA. STAGE 5 ASKING FOR MONEY OR CODES. PLEASE JOIN NOW STOP");
  });
  it("capitalises only English; Hindi and Tamil keep their own text and the nickname's case", () => {
    expect(renderTaar({ ...input, lang: "hi" }).text).toBe(`तार। Amma। चरण 3 ${LOCALES.hi["stage.3.plain"]}। अभी जुड़ें`);
    const ta = renderTaar({ ...input, lang: "ta" }).text;
    expect(ta).toContain("Amma");
    expect(ta).not.toContain("AMMA");
  });
  it("has exactly two buttons: a URL to the séance and a callback to hang up, labelled from i18n", () => {
    const [join, hangup] = buttons(renderTaar(input));
    expect(buttons(renderTaar(input))).toHaveLength(2);
    expect(join).toEqual({ text: "Join the séance", url: input.seanceUrl });
    expect(hangup).toEqual({ text: "Hang up now", callback_data: input.callbackData });
    const hi = buttons(renderTaar({ ...input, lang: "hi" }));
    expect(hi[0]?.text).toBe(LOCALES.hi["taar.telegram.join"]);
    expect(hi[1]?.text).toBe(LOCALES.hi["taar.telegram.hangup"]);
  });
  it("falls back to the English label when a translated string is empty", () => {
    const saved = LOCALES.hi["taar.telegram.hangup"];
    (LOCALES.hi as Record<string, string>)["taar.telegram.hangup"] = "";
    try {
      expect(buttons(renderTaar({ ...input, lang: "hi" }))[1]?.text).toBe("Hang up now");
    } finally {
      (LOCALES.hi as Record<string, string>)["taar.telegram.hangup"] = saved;
    }
    expect(t("hi", "taar.telegram.hangup")).toBe(saved);
  });
  it("sets no parse_mode and no other field than text and reply_markup", () => {
    expect(Object.keys(renderTaar(input)).sort()).toEqual(["reply_markup", "text"]);
    expect(JSON.stringify(renderTaar(input))).not.toContain("parse_mode");
  });
  it("keeps callback data within Telegram's 64 bytes", () => {
    const data = callbackDataFor("sess-aaaaaaaaaaa", "guardian0001");
    expect(data).toBe("Hsess-aaaaaaaaaaaguardian0001");
    expect(new TextEncoder().encode(data).length).toBeLessThanOrEqual(64);
  });
  it("carries nothing but the nickname, stage, label and link: no digits other than the stage", () => {
    const text = renderTaar({ ...input, nickname: "Nana 12" }).text;
    expect(text).toContain("NANA 12");
    expect(text.replace(/NANA 12/, "").match(/\d+/g)).toEqual(["3"]);
  });
});
