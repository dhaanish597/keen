// A small synthetic lexicon for matcher tests. It covers every language list, so a test can
// show that matching ignores the session language. Phrases here are not the bundled ones.
import { compileConfig, type EngineConfig } from "../../../src/config/load.ts";
import { rawConfig } from "./raw.ts";

export const FIXTURE_PHRASES = {
  ISOLATION_DEMAND: {
    en: ["do not tell anyone"],
    hi: ["किसी को मत बताना"],
    ta: ["யாரிடமும் சொல்லாதீர்கள்"],
    hinglish: ["kisi ko mat batana"],
    tanglish: ["yaarukitta solladhinga"],
  },
  CREDENTIAL_REQUEST: {
    en: ["otp", "read me the otp"],
    hinglish: ["otp batao"],
  },
  PAYMENT_DEMAND: { en: ["safe account"], hinglish: ["paisa bhejo"] },
  AUTHORITY_CLAIM: { en: ["cyber crime branch"] },
  URGENCY_THREAT: { en: ["right now", "right now or else"] },
  LEGIT_MARKER: { en: ["we will never ask for your otp", "we never ask for otp"] },
} as const;

export const FIXTURE_CONFIG: EngineConfig = compileConfig(
  rawConfig({
    ISOLATION_DEMAND: { ...FIXTURE_PHRASES.ISOLATION_DEMAND },
    CREDENTIAL_REQUEST: { ...FIXTURE_PHRASES.CREDENTIAL_REQUEST },
    PAYMENT_DEMAND: { ...FIXTURE_PHRASES.PAYMENT_DEMAND },
    AUTHORITY_CLAIM: { ...FIXTURE_PHRASES.AUTHORITY_CLAIM },
    URGENCY_THREAT: { ...FIXTURE_PHRASES.URGENCY_THREAT },
    LEGIT_MARKER: { ...FIXTURE_PHRASES.LEGIT_MARKER },
  }),
);
