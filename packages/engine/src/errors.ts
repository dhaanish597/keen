// Thrown when a bundled data file (lexicon, weights, redaction config) fails its schema.
// The message names the file and the zod issue path, never file content.
export class EngineConfigError extends Error {
  readonly file: string;
  readonly path: string;

  constructor(file: string, path: string) {
    super(`Invalid engine config in ${file} at ${path === "" ? "(root)" : path}`);
    this.name = "EngineConfigError";
    this.file = file;
    this.path = path;
  }
}
