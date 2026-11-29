// The engine tsconfig loads no Node types (the engine itself must not use them). Only the
// purity test reads files, so this declares the three calls it makes.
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
