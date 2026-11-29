/// <reference types="@cloudflare/vitest-pool-workers/types" />
// Vite rewrites the literal `import.meta.url` in the config file; the Worker tsconfig has no DOM or Node types.
interface ImportMeta {
  readonly url: string;
}
