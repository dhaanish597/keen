// The engine tsconfig loads no Node types (the engine itself must not use them). Only the
// purity test reads files; this declares the calls it makes. Same pattern as
// test/redaction/node-shim.d.ts; identical overloads merge.
declare module "node:fs" {
  export function readFileSync(path: string, encoding: "utf8"): string;
  export function readdirSync(path: string): string[];
}
declare module "node:path" {
  export function join(...parts: string[]): string;
}
interface ImportMeta {
  readonly dirname: string;
}
