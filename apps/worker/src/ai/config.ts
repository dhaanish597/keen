// Provider constants. Every value here was confirmed by a live call (docs/DECISIONS.md D13, D39, D40).
export const GROQ_MODEL = "openai/gpt-oss-20b";
export const WORKERS_AI_MODEL = "@cf/openai/gpt-oss-20b";
export const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
export const AI_CONFIG = {
  // One abort signal per provider, shared by the first attempt and its repair (requirement 4.2).
  providerTimeoutMs: 2500,
  // Groq counts tokens against 8,000 a minute; "low" reasoning cuts completion tokens by 3.6x (D40).
  groqMaxCompletionTokens: 768,
  workersAiMaxTokens: 1024,
  reasoningEffort: "low",
  // Groq 429: skip the provider in this isolate for retry-after seconds (requirement 4.4).
  cooldown: { defaultSeconds: 30, maxSeconds: 60 },
  // Request body limit for POST /api/analyze (requirement 3.4).
  maxBodyBytes: 16 * 1024,
} as const;
// Largest size of packages/engine/prompts/signal-extractor.v1.md (D40). Groq allows 8,000 tokens a
// minute, so prompt length is what buys calls; a test fails when the file grows past this.
export const PROMPT_CHAR_BUDGET = 6500;
