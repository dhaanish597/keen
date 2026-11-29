// Dependencies the routes receive, so tests can replace the clock, the counters and the network.
import { createD1CounterStore } from "../limits/d1-counter-store.ts";
import type { CounterStore } from "../limits/counter-store.ts";
import { createCooldown } from "./cooldown.ts";
import { AI_CONFIG } from "./config.ts";
import type { Cooldown } from "./cooldown.ts";
import { SIGNAL_EXTRACTOR_PROMPT } from "./prompts.generated.ts";
export type AppDeps = Readonly<{
  fetch: typeof fetch;
  now: () => number;
  cooldown: Cooldown;
  counterStore: (env: Env) => CounterStore;
  systemPrompt: string;
  providerTimeoutMs: number;
}>;
export function resolveDeps(deps: Partial<AppDeps>): AppDeps {
  return {
    fetch: deps.fetch ?? ((input, init) => fetch(input, init)),
    now: deps.now ?? Date.now,
    // One per createApp call: index.ts calls it once at module scope, so this is per isolate.
    cooldown: deps.cooldown ?? createCooldown(),
    counterStore: deps.counterStore ?? ((env) => createD1CounterStore(env.DB)),
    systemPrompt: deps.systemPrompt ?? SIGNAL_EXTRACTOR_PROMPT,
    providerTimeoutMs: deps.providerTimeoutMs ?? AI_CONFIG.providerTimeoutMs,
  };
}
